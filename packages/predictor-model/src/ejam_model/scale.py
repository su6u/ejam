"""
predictive distribution: log A = log point + s e, e ~ t(4), log s = theta . x

theta minimises the closed-form t(4) CRPS (minimum-CRPS / EMOS estimation) of the location
model's out-of-sample log residuals for 2017..T-1, each season forecast from data before it,
with season weights DECAY^(T-1-y) and equal total weight per season; every covariate in x is
known before season T
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np
import pandas as pd
from scipy import optimize, special, stats

from .data import N_ROUNDS, Tensor

NU = 4.0
DECAY = 0.55
PANEL_FIRST = 2017
RIDGE = 1e-4
PAST_LOOKBACK = 3
PAST_KAPPA = 2.0
GROUP_KAPPA = 5.0
NUMERIC = (
    "lp", "yod", "gap", "sig_ratio", "vol", "dlast", "mad_yoy", "spread_r1", "spread_fin", "move",
    "partial_last", "trend_mag", "pwd", "female", "past_rms", "past_n", "past_rms_prog", "past_rms_inst",
    "eq_last", "n1_hist",
)
CATS = ("OPEN", "EWS", "OBC-NCL", "SC", "ST")
QUOTAS = ("AI", "HS", "OS")
INSTYPES = ("IIT", "NIT", "IIIT", "CFI")


@dataclass
class Base:
    """A location forecast for one year, aligned with Tensor.keys."""

    year: int
    point: np.ndarray
    covered: np.ndarray
    sigma_v4: np.ndarray
    yod: np.ndarray
    last_year: np.ndarray
    wm: np.ndarray


def t4_cdf(z):
    z = np.asarray(z, dtype=float)
    z2 = z * z
    return 0.5 + z * (z2 + 6.0) / (2.0 * (z2 + 4.0) ** 1.5)


def _t_const(nu: float) -> float:
    return 2 * np.sqrt(nu) * special.beta(0.5, nu - 0.5) / ((nu - 1) * special.beta(0.5, nu / 2) ** 2)


def crps_t(z: np.ndarray, nu: float = NU):
    """(c(z), c(z) - z c'(z)) for the standard t_nu: CRPS(mu, s; y) = s c((y - mu)/s)."""
    z = np.asarray(z, float)
    F = special.stdtr(nu, z)
    f = stats.t.pdf(z, nu)
    g = 2 * f * (nu + z * z) / (nu - 1) - _t_const(nu)
    return z * (2 * F - 1) + g, g


def mean_crps(e: np.ndarray, s: np.ndarray, nu: float = NU) -> float:
    c, _ = crps_t(e / s, nu)
    return float(np.mean(s * c))


def best_constant_scale(e: np.ndarray, nu: float = NU) -> float:
    grid = np.exp(np.linspace(np.log(0.02), np.log(3.0), 240))
    e = np.clip(e, -3, 3)
    return float(grid[int(np.argmin([mean_crps(e, np.full(len(e), s), nu) for s in grid]))])


def _last_two(present: np.ndarray):
    n, ty = present.shape
    if ty == 0:
        none = np.full(n, -1, dtype=int)
        return none, none.copy()
    col = np.where(present, np.arange(ty)[None, :], -1)
    l1 = col.max(axis=1)
    col2 = np.where(present & (np.arange(ty)[None, :] < l1[:, None]), np.arange(ty)[None, :], -1)
    return l1, col2.max(axis=1)


def key_features(tm: Tensor, y: int, base: Base) -> pd.DataFrame:
    """Scale covariates for season y, from data before y only."""
    hist = tm.years < y
    cr = tm.cr[:, hist]
    orank = tm.orank[:, hist]
    yrs = tm.years[hist]
    if not hist.any():
        cr = np.full((tm.n, 1, N_ROUNDS), np.nan)
        orank = cr.copy()
        yrs = np.array([y - 1])
    has = np.isfinite(cr)
    present = has.any(axis=2)
    lr = np.where(has, np.arange(1, N_ROUNDS + 1)[None, None, :], 0).max(axis=2)
    n = tm.n
    ii = np.arange(n)
    fin = np.full(present.shape, np.nan)
    fin_or = np.full(present.shape, np.nan)
    a, b = np.nonzero(lr > 0)
    fin[a, b] = cr[a, b, lr[a, b] - 1]
    fin_or[a, b] = orank[a, b, lr[a, b] - 1]
    l1, l2 = _last_two(present)
    ok1, ok2 = l1 >= 0, l2 >= 0
    lf = np.log(np.maximum(fin, 1.0))

    def at(mat, col, ok):
        out = np.full(n, np.nan)
        out[ok] = mat[ii[ok], col[ok]]
        return out

    f_last, f_prev = at(lf, l1, ok1), at(lf, l2, ok2)
    rec = np.cumsum(present[:, ::-1], axis=1)[:, ::-1]
    inw = present & (rec <= 4)
    cnt = inw.sum(axis=1)
    mu = np.where(inw, lf, 0).sum(axis=1) / np.maximum(cnt, 1)
    var = np.where(inw, (lf - mu[:, None]) ** 2, 0).sum(axis=1) / np.maximum(cnt - 1, 1)
    vol = np.where(cnt >= 2, np.sqrt(var), np.nan)
    diffs = [np.where(inw[:, j] & inw[:, j - 1], np.abs(lf[:, j] - lf[:, j - 1]), np.nan) for j in range(1, lf.shape[1])]
    dd = np.stack(diffs, axis=1) if diffs else np.full((n, 1), np.nan)
    with np.errstate(all="ignore"):
        mad_yoy = np.nanmean(dd, axis=1)
    cr_l = np.full((n, N_ROUNDS), np.nan)
    or_l = np.full((n, N_ROUNDS), np.nan)
    cr_l[ok1] = cr[ii[ok1], l1[ok1], :]
    or_l[ok1] = orank[ii[ok1], l1[ok1], :]
    lr_last = np.where(ok1, lr[ii, np.maximum(l1, 0)], 0)
    year_max_round = lr.max(axis=0)
    lr_year_max = np.where(ok1, year_max_round[np.maximum(l1, 0)], 0)
    partial_last = (ok1 & (lr_last < lr_year_max)).astype(float)
    r1 = cr_l[:, 0]
    with np.errstate(all="ignore"):
        move = np.log(np.maximum(at(fin, l1, ok1), 1.0) / np.maximum(r1, 1.0))
        spread_fin = np.log(np.maximum(at(fin, l1, ok1), 1.0) / np.maximum(at(fin_or, l1, ok1), 1.0))
        spread_r1 = np.log(np.maximum(r1, 1.0) / np.maximum(or_l[:, 0], 1.0))
    # OR == CR in the final round means one seat was allotted, so the cutoff is a single rank draw
    okp = present & np.isfinite(fin_or)
    eq = np.where(okp, (fin_or == fin).astype(float), np.nan)
    cnt_p = okp.sum(axis=1)
    n1_hist = np.where(cnt_p > 0, np.nansum(eq, axis=1) / np.maximum(cnt_p, 1), np.nan)
    last_p = np.where(okp, np.arange(okp.shape[1])[None, :], -1).max(axis=1)
    eq_last = np.full(n, np.nan)
    jp = np.nonzero(last_p >= 0)[0]
    eq_last[jp] = eq[jp, last_p[jp]]

    meta = tm.meta
    st = meta["seat_type"].astype(str).to_numpy()
    pwd = np.char.find(st.astype(str), "(PwD)") >= 0
    lp = np.log(np.maximum(base.point, 1.0))
    with np.errstate(all="ignore"):
        df = pd.DataFrame({
            "lp": lp,
            "yod": base.yod,
            "gap": y - base.last_year,
            "vol": vol,
            "mad_yoy": mad_yoy,
            "dlast": np.abs(f_last - f_prev),
            "sig_ratio": np.log(base.sigma_v4 / np.maximum(base.point, 1.0)),
            "trend_mag": np.abs(lp - np.log(np.maximum(base.wm, 1.0))),
            "spread_fin": spread_fin,
            "spread_r1": spread_r1,
            "move": move,
            "partial_last": partial_last,
            "pwd": pwd.astype(float),
            "female": (meta["gender"].astype(str).to_numpy() != "Gender-Neutral").astype(float),
            "eq_last": eq_last,
            "n1_hist": n1_hist,
            "quota": meta["quota"].astype(str).to_numpy(),
            "cat": np.array([s.replace(" (PwD)", "") for s in st]),
            "inst": meta["instype"].astype(str).to_numpy(),
        })
    return df


def group_codes(meta: pd.DataFrame, level: str) -> np.ndarray:
    if level == "prog":
        k = meta["institute_id"].astype(str) + "|" + meta["program_id"].astype(str) + "|" + meta["degree"].astype(str) + "|" + meta["duration_years"].astype(str)
    elif level == "inst":
        k = meta["institute_id"].astype(str)
    else:
        raise ValueError(level)
    return pd.factorize(k.to_numpy())[0]


class Panel:
    """Out-of-sample base forecasts, features and log residuals for a range of years."""

    def __init__(self, full: Tensor, base_fn: Callable[[int], Base], years):
        self.t = full
        self.years = [int(y) for y in years]
        self.base: dict[int, Base] = {}
        self.feat: dict[int, pd.DataFrame] = {}
        self.actual: dict[int, np.ndarray] = {}
        fin = full.final
        for y in self.years:
            b = base_fn(y)
            self.base[y] = b
            self.feat[y] = key_features(full.masked(y, 0), y, b)
            self.actual[y] = fin[:, full.year_index(y)] if (full.years == y).any() else np.full(full.n, np.nan)

    def resid(self, y: int) -> np.ndarray:
        b = self.base[y]
        a = self.actual[y]
        with np.errstate(all="ignore"):
            e = np.log(a) - np.log(np.maximum(b.point, 1.0))
        return np.where(b.covered & np.isfinite(a), e, np.nan)

    def past_error_feature(self, y: int):
        E = [self.resid(yy) for yy in range(y - PAST_LOOKBACK, y) if yy in self.base]
        n = self.t.n
        if not E:
            return np.full(n, np.nan), np.zeros(n)
        E = np.stack(E, axis=1)
        m = np.isfinite(E).sum(axis=1)
        ss = np.nansum(E**2, axis=1)
        v = E[np.isfinite(E)]
        s0 = float(np.sqrt(np.mean(v**2))) if len(v) else 0.3
        return np.sqrt((ss + PAST_KAPPA * s0**2) / (m + PAST_KAPPA)), m.astype(float)

    def group_past_error(self, y: int, codes: np.ndarray):
        E = [self.resid(yy) for yy in range(y - PAST_LOOKBACK, y) if yy in self.base]
        n = self.t.n
        if not E:
            return np.full(n, np.nan)
        E = np.stack(E, axis=1)
        fin = np.isfinite(E)
        sq = np.where(fin, E**2, 0.0).sum(axis=1)
        cnt = fin.sum(axis=1).astype(float)
        G = int(codes.max()) + 1
        ss_g = np.bincount(codes, weights=sq, minlength=G)
        m_g = np.bincount(codes, weights=cnt, minlength=G)
        s0sq = float(sq.sum() / max(cnt.sum(), 1.0))
        return np.sqrt((ss_g + GROUP_KAPPA * s0sq) / (m_g + GROUP_KAPPA))[codes]

    def with_past(self, y: int, df: pd.DataFrame) -> pd.DataFrame:
        df = df.copy()
        rms, m = self.past_error_feature(y)
        df["past_rms"] = np.log(rms)
        df["past_n"] = m
        df["past_rms_prog"] = np.log(self.group_past_error(y, group_codes(self.t.meta, "prog")))
        df["past_rms_inst"] = np.log(self.group_past_error(y, group_codes(self.t.meta, "inst")))
        return df


@dataclass
class Design:
    numeric: tuple = NUMERIC
    cats: tuple = ("cat", "quota", "inst")
    clip_q: float = 0.005
    stats_: dict = field(default_factory=dict)
    cols_: list = field(default_factory=list)

    def fit(self, df: pd.DataFrame) -> "Design":
        self.stats_ = {}
        for nm in self.numeric:
            if nm == "yod":
                continue
            x = df[nm].to_numpy(dtype=float)
            miss = ~np.isfinite(x)
            v = x[~miss]
            lo, hi = np.quantile(v, [self.clip_q, 1 - self.clip_q]) if len(v) else (0.0, 1.0)
            med = float(np.median(v)) if len(v) else 0.0
            xc = np.clip(np.where(miss, med, x), lo, hi)
            self.stats_[nm] = (float(lo), float(hi), med, float(xc.mean()), float(xc.std() or 1.0), bool(miss.any()))
        return self

    def transform(self, df: pd.DataFrame) -> np.ndarray:
        cols, names = [np.ones(len(df))], ["const"]
        for nm in self.numeric:
            if nm == "yod":
                yv = df["yod"].to_numpy(dtype=float)
                for v in (1, 2, 3):
                    cols.append((yv == v).astype(float))
                    names.append(f"yod={v}")
                continue
            lo, hi, med, mu, sd, has_miss = self.stats_[nm]
            x = df[nm].to_numpy(dtype=float)
            miss = ~np.isfinite(x)
            cols.append((np.clip(np.where(miss, med, x), lo, hi) - mu) / sd)
            names.append(nm)
            if has_miss:
                cols.append(miss.astype(float))
                names.append(f"{nm}_na")
        levels = {"cat": CATS[1:], "quota": QUOTAS[1:], "inst": INSTYPES[1:]}
        for c in self.cats:
            vals = df[c].astype(str).to_numpy()
            for lv in levels[c]:
                cols.append((vals == lv).astype(float))
                names.append(f"{c}={lv}")
            if c == "quota":
                cols.append((~np.isin(vals, QUOTAS)).astype(float))
                names.append("quota=other")
        self.cols_ = names
        return np.stack(cols, axis=1)


def fit_theta(X: np.ndarray, e: np.ndarray, w: np.ndarray, nu: float = NU, ridge: float = RIDGE) -> np.ndarray:
    w = w / w.sum()
    p = X.shape[1]
    th = np.zeros(p)
    th[0] = np.log(np.median(np.abs(e)) + 1e-3)
    pen = np.full(p, ridge)
    pen[0] = 0.0

    def fg(theta):
        s = np.exp(np.clip(X @ theta, -8, 4))
        c, g = crps_t(e / s, nu)
        return float(np.sum(w * s * c)) + float(np.sum(pen * theta**2)), X.T @ (w * s * g) + 2 * pen * theta

    return optimize.minimize(fg, th, jac=True, method="L-BFGS-B", options={"maxiter": 2000}).x


@dataclass
class FittedScale:
    design: Design
    theta: np.ndarray
    n_fit: int
    fit_years: list

    def scale(self, df: pd.DataFrame) -> np.ndarray:
        return np.exp(np.clip(self.design.transform(df) @ self.theta, -8, 4))

    def coefficients(self) -> dict:
        return dict(zip(self.design.cols_, map(float, self.theta)))


def fit_scale(panel: Panel, T: int) -> FittedScale:
    years = [y for y in range(PANEL_FIRST, T) if y in panel.base]
    dfs, es, ws = [], [], []
    for y in years:
        r = panel.resid(y)
        ok = np.isfinite(r)
        if not ok.any():
            continue
        dfs.append(panel.with_past(y, panel.feat[y]).loc[ok])
        es.append(r[ok])
        ws.append(np.full(ok.sum(), DECAY ** (T - 1 - y) / ok.sum()))
    df = pd.concat(dfs, ignore_index=True)
    e, w = np.concatenate(es), np.concatenate(ws)
    design = Design().fit(df)
    theta = fit_theta(design.transform(df), e, w)
    return FittedScale(design=design, theta=theta, n_fit=len(e), fit_years=years)


def target_features(panel: Panel, T: int, base_T: Base) -> pd.DataFrame:
    """Features for the target year T (history only), incl. past-error features from T-3..T-1."""
    df = key_features(panel.t.masked(T, 0), T, base_T)
    panel.base[T] = base_T
    panel.actual[T] = np.full(panel.t.n, np.nan)
    return panel.with_past(T, df)
