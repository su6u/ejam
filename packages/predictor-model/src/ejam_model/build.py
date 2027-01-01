"""
assembles the jam-josaa-v5 predictor index for a target year

columns: the v4 index schema, so existing consumers keep working, plus
  log_scale                t(4) scale of log(final / predicted_closing_rank)
  union_closing_rank       female-only rows: the gender-neutral sibling's prediction and scale,
  union_log_scale          since a female candidate is considered for both pools
round{j}_mean is the predicted cumulative closing rank of round j, and sigma_effective the
rank-space spread point * s / sqrt(2), which keeps v4's sigma on the same footing

in season, rows with a published round also carry
  drift_pi, drift_scale, drift_shape        lists of 6: the law of "admitted by round j" for
                                            rounds still to come, entry fill_round - 1 the final law
  union_anchor_closing_rank, union_drift_*  female-only rows: the gender-neutral sibling's final law
and round{j}_mean of a published round is its observed running maximum closing rank
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import pandas as pd
import pyarrow as pa
from scipy import stats

from . import MODEL_VERSION
from .base import rnd, v4_index
from .data import N_ROUNDS, Tensor
from .inseason import SCHEDULE, Nowcast, hurdle_quantile, nowcast
from .pooling import Location, pool_frame
from .rounds import profiles, season_rounds
from .scale import Base, Panel, best_constant_scale, fit_scale, target_features

COLD_BACK = 3
SQRT2 = math.sqrt(2.0)
T4_Q84 = float(stats.t.ppf(0.84, 4))


@dataclass
class Forecast:
    """Everything the index needs for one target year, aligned with tensor keys."""

    point: np.ndarray  # predicted final closing rank (NaN = no prediction)
    log_scale: np.ndarray
    covered: np.ndarray
    tier: np.ndarray  # "" for keys with history, A/B/C for cold-start keys
    v4: object
    rho: np.ndarray  # (n, 6)
    fill_round: np.ndarray
    n_rounds: int
    inseason: np.ndarray  # key has a published round of T and an in-season law
    scale_model: object
    nowcast: Nowcast | None = None
    unpublished_kept: np.ndarray | None = None  # in season: keys without a round kept (scrape gaps)


def _base(loc: Location, y: int) -> Base:
    p = loc.parts(y)
    idx = p["v4"]
    cov = p["cov"]
    lp = loc.hist_point(y)
    return Base(
        year=y,
        point=np.where(cov, np.exp(lp), np.nan),
        covered=cov,
        sigma_v4=np.where(cov, np.maximum(idx.sigma_effective, 1.0), np.nan),
        yod=np.where(cov, idx.years_of_data, 0).astype(float),
        last_year=np.where(cov, idx.last_data_year, np.nan),
        wm=np.where(cov, idx.weighted_mean, np.nan),
    )


def cold_scales(loc: Location, T: int) -> dict:
    """(tier + PwD) -> t_4 log scale fitted on cold-start keys of T-3..T-1."""
    pwd = loc.pwd
    E, G = [], []
    for y in range(T - COLD_BACK, T):
        act = loc.actual(y)
        if act is None:
            continue
        lp, cov, tier = loc.point(y)
        m = (tier != "") & np.isfinite(lp) & np.isfinite(act)
        E.append(np.log(act[m]) - lp[m])
        G.append(np.char.add(tier[m].astype(str), np.where(pwd[m], "P", "N")))
    if not E:
        return {}
    E, G = np.concatenate(E), np.concatenate(G)
    out = {}
    for g in ("AN", "AP", "BN", "BP", "CN", "CP"):
        m = G == g
        if m.sum() < 30:
            m = np.char.endswith(G, g[-1])
        if m.sum() < 30:
            m = np.ones(len(G), bool)
        out[g] = best_constant_scale(E[m])
    return out


def forecast(full: Tensor, T: int, *, exists_T: np.ndarray | None = None, n_rounds_T: int | None = None,
             rounds_known: int = 0) -> Forecast:
    """v5 forecast for target year T. ``full`` may contain years after T (backtests); only data
    before T (plus ``rounds_known`` rounds of T) is used."""
    loc = Location(full)
    years = [y for y in range(2017, T) if (full.years == y).any()]
    panel = Panel(full, lambda y: _base(loc, y), years)
    fs = fit_scale(panel, T)
    lp, covered, tier = loc.point(T, exists_T)
    base_T = _base(loc, T)
    s = fs.scale(target_features(panel, T, base_T))
    cs = cold_scales(loc, T)
    pwd = loc.pwd
    cold = tier != ""
    if cold.any():
        s_c = np.array([cs.get(f"{a}{'P' if p else 'N'}", np.nan) for a, p in zip(tier, pwd)])
        s = np.where(cold, s_c, s)
    point = np.where(covered, np.exp(lp), np.nan)

    nr = season_rounds(full.masked(T - 1, N_ROUNDS))
    # the round count is announced with the counselling schedule: before it, last season's
    n_rounds = int(n_rounds_T or (SCHEDULE.get(T) if rounds_known >= 1 else None) or nr.get(T - 1, N_ROUNDS))
    tk = full.masked(T, rounds_known)
    v4 = v4_index(tk, T)
    rho = profiles(full.masked(T, 0), T, n_rounds)
    # the fill round comes from history only: v4 counts the season in progress as a year whose
    # last round is the latest published one, which drags fill_round down in season
    cold_fill = loc.parts(T)["v4"].fill_round
    fill = np.where(np.isfinite(cold_fill), np.minimum(cold_fill, n_rounds), n_rounds).astype(int)

    inseason = np.zeros(full.n, bool)
    nc = None
    kept = None
    if rounds_known >= 1:
        nc = nowcast(tk, T, lambda y: np.exp(loc.hist_point(y)), n_rounds_T=n_rounds)
    if nc is not None:
        inseason = nc.anchored
        unpublished = nc.anchor == 0
        # an unpublished key of an institute that published does not run this season, while a
        # wholly missing institute is a scrape gap and keeps its keys
        inst = pd.factorize(full.meta["institute_id"].astype(str))[0]
        inst_pub = np.bincount(inst, weights=(~unpublished).astype(float), minlength=inst.max() + 1)[inst] > 0
        kept = unpublished & covered & (~inst_pub if exists_T is None else np.asarray(exists_T, bool))
        point = np.where(kept, point * np.exp(nc.eta), point)
        q50 = hurdle_quantile(0.5, nc.c_anchor, nc.final_pi, nc.final_scale, nc.final_shape)
        q16 = hurdle_quantile(0.16, nc.c_anchor, nc.final_pi, nc.final_scale, nc.final_shape)
        q84 = hurdle_quantile(0.84, nc.c_anchor, nc.final_pi, nc.final_scale, nc.final_shape)
        # t_4 stand-in for consumers without the in-season law (the engine uses the law itself)
        s_eq = np.maximum(np.log(np.maximum(q84, 1.0) / np.maximum(q16, 1.0)) / (2 * T4_Q84), 0.005)
        # the rank with a 50 % chance: a rank within a published round's cutoff is already in
        m_a = nc.published_max[np.arange(full.n), np.maximum(nc.anchor, 1) - 1]
        point = np.where(inseason, np.fmax(q50, m_a), point)
        s = np.where(inseason, s_eq, s)
        covered = inseason | kept
    return Forecast(point=point, log_scale=s, covered=covered & np.isfinite(point) & np.isfinite(s), tier=tier,
                    v4=v4, rho=rho, fill_round=fill, n_rounds=n_rounds, inseason=inseason, scale_model=fs,
                    nowcast=nc, unpublished_kept=kept)


def retain(full: Tensor, T: int, fc: Forecast, *, exists_T: np.ndarray | None = None) -> np.ndarray:
    """Keys to publish: ran in T-1 or are in the year-T seat matrix when given; otherwise seen
    in the last four seasons while the same program (any seat pool) ran in T-1."""
    if fc.nowcast is not None:
        # in season the published rounds say which programs run
        return (fc.inseason | fc.unpublished_kept) & fc.covered
    hist = full.years < T
    fin = full.final[:, hist]
    yrs = full.years[hist]
    pres = np.isfinite(fin)
    last = np.where(pres, yrs[None, :], -1).max(1)
    gap = T - last
    if exists_T is not None:
        keep = np.asarray(exists_T, bool) | (gap <= 1)
    else:
        pc = pool_frame(full.meta)["prog_code"].to_numpy()
        prev = pres[:, -1] if pres.shape[1] and yrs[-1] == T - 1 else np.zeros(full.n, bool)
        prog_prev = np.bincount(pc, weights=prev.astype(float), minlength=pc.max() + 1)[pc] > 0
        keep = (gap <= 1) | ((gap <= 4) & prog_prev)
    return keep & fc.covered


def siblings(full: Tensor, keep: np.ndarray) -> np.ndarray:
    """Index of each female-only key's kept gender-neutral sibling (-1 = none)."""
    m = full.meta
    gk = (m["institute_id"] + "|" + m["program_id"] + "|" + m["degree"] + "|" + m["duration_years"].astype(str)
          + "|" + m["seat_type"] + "|" + m["quota"]).to_numpy()
    g = m["gender"].astype(str).to_numpy()
    gn = {k: i for i, k in enumerate(gk) if g[i] == "Gender-Neutral" and keep[i]}
    return np.array([gn.get(gk[i], -1) if g[i] != "Gender-Neutral" else -1 for i in range(full.n)])


def union_columns(full: Tensor, fc: Forecast, keep: np.ndarray):
    sib = siblings(full, keep)
    ok = sib >= 0
    up = np.full(full.n, np.nan)
    us = np.full(full.n, np.nan)
    up[ok] = fc.point[sib[ok]]
    us[ok] = fc.log_scale[sib[ok]]
    return up, us


def published_union(published_max: np.ndarray, rows: np.ndarray, sib: np.ndarray) -> np.ndarray:
    """Published rounds' running-max cutoffs for ``rows``. A female candidate is admitted by a
    published round when her pool's or the gender-neutral sibling's cutoff covers her rank, so
    female-only rows take the larger of the two (only where her own pool published that round)."""
    pub = published_max[rows]
    pub_sib = np.where((sib >= 0)[:, None], published_max[np.maximum(sib, 0)], np.nan)
    return np.fmax(pub, np.where(np.isfinite(pub), pub_sib, np.nan))


def inseason_fill(fc: Forecast) -> np.ndarray:
    """In season the final law sits after the latest published round (a key whose history says
    it fills by round 4 can still move after a published round 4); keys whose latest round is
    the season's last keep it."""
    nc = fc.nowcast
    last = min(fc.n_rounds, N_ROUNDS)
    fill = fc.fill_round.copy()
    a = nc.anchor
    ins = fc.inseason
    fill[ins] = np.where(a[ins] >= last, a[ins], np.clip(np.maximum(fill[ins], a[ins] + 1), 1, last))
    return fill


def drift_lists(fc: Forecast, rows: np.ndarray, fill: np.ndarray):
    """(pi, scale, shape) lists of 6 per row for in-season rows, None otherwise."""
    nc = fc.nowcast
    out = ([], [], [])
    for i, f in zip(rows, fill):
        if nc is None or not fc.inseason[i]:
            for o in out:
                o.append(None)
            continue
        a = int(nc.anchor[i])
        vals = [np.full(N_ROUNDS, np.nan) for _ in range(3)]
        for j in range(a + 1, int(f)):
            vals[0][j - 1], vals[1][j - 1], vals[2][j - 1] = nc.pi[i, j - 1], nc.scale[i, j - 1], nc.shape[i, j - 1]
        vals[0][f - 1], vals[1][f - 1], vals[2][f - 1] = nc.final_pi[i], nc.final_scale[i], nc.final_shape[i]
        for o, v in zip(out, vals):
            o.append([float(x) if np.isfinite(x) else None for x in v])
    return out


def _i32(x) -> pd.array:
    v = rnd(np.asarray(x, dtype=float))
    return pd.array(np.where(np.isfinite(v), v, np.nan), dtype="Int32")


def index_frame(full: Tensor, T: int, fc: Forecast, keep: np.ndarray) -> pd.DataFrame:
    """Rows in the predictor-index schema (+ v5 columns), sorted like v4's output."""
    v4 = fc.v4
    nc = fc.nowcast
    up, us = union_columns(full, fc, keep)
    rows = np.nonzero(keep)[0]
    m = full.meta.iloc[rows].reset_index(drop=True)
    p = fc.point[rows]
    s = fc.log_scale[rows]
    hist = v4.has_row[rows]
    yod = np.where(hist, v4.years_of_data[rows], 0).astype(int)
    fill = (inseason_fill(fc) if nc is not None else fc.fill_round)[rows]
    # per-round predicted cumulative closing ranks; the fill round is the final itself
    rm = p[:, None] * np.exp(fc.rho[rows])
    jj = np.arange(N_ROUNDS)[None, :]
    rm = np.where(jj == (fill - 1)[:, None], p[:, None], rm)
    rm = np.where(jj < fill[:, None], rm, np.nan)
    n = len(rows)
    anchor_round = np.where(v4.anchor_round[rows] > 0, v4.anchor_round[rows], np.nan)
    anchor_cr = v4.anchor_closing_rank[rows]
    ua = np.full(n, np.nan)
    upi, usc, ush = ua.copy(), ua.copy(), ua.copy()
    dpi, dsc, dsh = drift_lists(fc, rows, fill)
    if nc is not None:
        ins = fc.inseason[rows]
        a = nc.anchor[rows]
        sib = siblings(full, keep)[rows]
        pub = published_union(nc.published_max, rows, sib)
        # rounds to come: the median of their law
        med = hurdle_quantile(0.5, nc.c_anchor[rows][:, None], nc.pi[rows], nc.scale[rows], nc.shape[rows])
        rm_in = np.where(np.isfinite(med) & (jj >= a[:, None]) & (jj < (fill - 1)[:, None]), med, p[:, None])
        rm_in = np.where(jj < a[:, None], pub, rm_in)
        rm_in = np.where(jj < fill[:, None], rm_in, np.nan)
        rm = np.where(ins[:, None], rm_in, rm)
        anchor_round = np.where(ins, a, np.nan)
        anchor_cr = np.where(ins, nc.c_anchor[rows], np.nan)
        si = np.nonzero((sib >= 0) & fc.inseason[np.maximum(sib, 0)])[0]
        sk = sib[si]
        ua[si], upi[si], usc[si], ush[si] = nc.c_anchor[sk], nc.final_pi[sk], nc.final_scale[sk], nc.final_shape[sk]
    sigma_eff = np.maximum(1.0, p * s / SQRT2)
    years_or_last = np.where(hist, v4.last_data_year[rows], T - 1)
    out = pd.DataFrame({
        "institute_id": m["institute_id"].astype(str),
        "program_id": m["program_id"].astype(str),
        "seat_type": m["seat_type"].astype(str),
        "quota": m["quota"].astype(str),
        "gender": m["gender"].astype(str),
        "instype": m["instype"].astype(str),
        "degree": m["degree"].astype(str),
        "duration_years": m["duration_years"].astype("int8"),
        "weighted_mean": _i32(np.where(hist, v4.weighted_mean[rows], p)),
        "weighted_std": _i32(np.where(hist, v4.weighted_std[rows], sigma_eff)),
        "trend_slope": _i32(np.where(hist, v4.trend_slope[rows], 0.0)),
        "sigma_base": _i32(sigma_eff),
        "sigma_effective": _i32(sigma_eff),
        "predicted_closing_rank": _i32(np.maximum(p, 1.0)),
        "data_quality": np.where(yod >= 3, "sufficient", np.where(yod == 2, "inferred", "pooled")),
        "years_of_data": pd.array(yod, dtype="Int32"),
        "last_data_year": _i32(years_or_last),
        "min_closing_rank": _i32(np.where(hist, v4.min_closing_rank[rows], p)),
        "max_closing_rank": _i32(np.where(hist, v4.max_closing_rank[rows], p)),
        **{f"round{j + 1}_mean": _i32(np.maximum(rm[:, j], 1.0)) for j in range(N_ROUNDS)},
        "fill_round": pd.array(fill, dtype="Int32"),
        "anchor_round": _i32(anchor_round),
        "anchor_closing_rank": _i32(anchor_cr),
        "log_scale": s.astype(float),
        "union_closing_rank": _i32(up[rows]),
        "union_log_scale": us[rows].astype(float),
        "drift_pi": pd.Series(dpi, dtype=object),
        "drift_scale": pd.Series(dsc, dtype=object),
        "drift_shape": pd.Series(dsh, dtype=object),
        "union_anchor_closing_rank": _i32(ua),
        "union_drift_pi": upi,
        "union_drift_scale": usc,
        "union_drift_shape": ush,
    })
    order = np.lexsort([out["gender"], out["quota"], out["seat_type"], out["duration_years"], out["degree"],
                        out["program_id"], out["institute_id"], out["instype"]])
    return out.iloc[order].reset_index(drop=True)


LIST_COLUMNS = ("drift_pi", "drift_scale", "drift_shape")


def to_table(df: pd.DataFrame) -> pa.Table:
    """Arrow table of the index; the in-season law lists are list<double> even when all null."""
    plain = df.drop(columns=[c for c in LIST_COLUMNS if c in df.columns])
    table = pa.Table.from_pandas(plain, preserve_index=False)
    for c in LIST_COLUMNS:
        if c in df.columns:
            table = table.append_column(c, pa.array(df[c].tolist(), type=pa.list_(pa.float64())))
    return table


def build(full: Tensor, T: int, *, exists_T: np.ndarray | None = None, n_rounds_T: int | None = None) -> tuple[pd.DataFrame, dict]:
    """(index rows, build report) for target year T using all data in ``full``."""
    k = 0
    if (full.years == T).any():
        has = np.isfinite(full.cr[:, full.year_index(T), :]).any(axis=0)
        k = int(np.nonzero(has)[0].max() + 1) if has.any() else 0
    fc = forecast(full, T, exists_T=exists_T, n_rounds_T=n_rounds_T, rounds_known=k)
    keep = retain(full, T, fc, exists_T=exists_T)
    df = index_frame(full, T, fc, keep)
    nc = fc.nowcast
    report = {
        "model": MODEL_VERSION,
        "prediction_year": T,
        "rounds_known": k,
        "rows": int(len(df)),
        "cold_start_rows": int((fc.tier[keep] != "").sum()),
        "inseason_rows": int(fc.inseason[keep].sum()),
        "inseason_settled_rows": int((fc.inseason & keep & (nc.final_pi == 0)).sum()) if nc is not None else 0,
        "unpublished_rows": int((fc.unpublished_kept & keep).sum()) if nc is not None else 0,
        "season_shift": list(nc.shift) if nc is not None else None,
        "dropped_stale_rows": int((fc.covered & ~keep).sum()),
        "n_rounds": fc.n_rounds,
        "scale_fit_rows": fc.scale_model.n_fit,
        "scale_fit_years": fc.scale_model.fit_years,
        "scale_coefficients": fc.scale_model.coefficients(),
    }
    return df, report
