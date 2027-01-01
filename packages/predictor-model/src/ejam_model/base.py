"""
jam-josaa-v4 own-history forecast, reproducing the DuckDB builder in data-cli exactly

v5 keeps it as each key's own level: its recency weights .5/.3/.15/.05 are already close to the
optimal local-level filter on these data (Kalman gain 0.58)
DuckDB semantics are kept: ROUND half away from zero, integer casts, MEDIAN of the other window
years, GREATEST(1, |a - med|) in the Huber guard, an integer trend slope, and v4's in-season
branch for keys with a published round of the target year
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .data import N_ROUNDS, Tensor

POOL_SHIFT = 0.0429
YEAR_WEIGHTS = (0.5, 0.3, 0.15, 0.05)
WINDOW = 4
HUBER_K = 1.8
HUBER_MIN = 0.1
ALPHA = 0.1
TREND_CAP = 0.03
TREND_GAP_MULT = 0.7
SIGMA_GAMMA = 0.85
SIGMA_K = 0.25
SIGMA_MIN = 8
SIGMA_INFLATION = 1.5
SPARSE_YEARS = 3
INSEASON_LOG_DRIFT = {1: 0.3, 2: 0.1, 3: 0.0, 4: 0.0, 5: 0.0, 6: 0.0}
INSEASON_SIGMA_RATIO = {1: 0.172, 2: 0.09, 3: 0.071, 4: 0.063, 5: 0.042, 6: 0.042}
INSEASON_MIN_ROUND = 2


def rnd(x):
    """DuckDB ROUND(): half away from zero."""
    x = np.asarray(x, dtype=float)
    return np.sign(x) * np.floor(np.abs(x) + 0.5)


@dataclass
class V4Index:
    has_row: np.ndarray
    weighted_mean: np.ndarray
    weighted_std: np.ndarray
    trend_slope: np.ndarray
    sigma_base: np.ndarray
    sigma_effective: np.ndarray
    predicted_closing_rank: np.ndarray
    years_of_data: np.ndarray
    last_data_year: np.ndarray
    min_closing_rank: np.ndarray
    max_closing_rank: np.ndarray
    round_means: np.ndarray  # (n, 6) historical recency-weighted round means, NaN = NULL
    fill_round: np.ndarray
    anchor_round: np.ndarray  # 0 = none
    anchor_closing_rank: np.ndarray


def _anchor(t: Tensor) -> np.ndarray:
    fin, pen = t.final, t.penult
    pen = np.where(np.isfinite(pen), pen, fin)
    return rnd(fin + ALPHA * np.maximum(0.0, fin - pen))


def _median_of_others(a: np.ndarray, inw: np.ndarray) -> np.ndarray:
    n, t = a.shape
    out = np.full((n, t), np.nan)
    big = np.where(inw, a, np.nan)
    for j in range(t):
        others = big.copy()
        others[:, j] = np.nan
        cnt = np.isfinite(others).sum(axis=1)
        with np.errstate(all="ignore"):
            med = np.nanmedian(others, axis=1) if t > 1 else np.full(n, np.nan)
        out[:, j] = np.where(inw[:, j] & (cnt > 0), med, np.nan)
    return out


def v4_index(t: Tensor, target_year: int, *, pool_shift: float = POOL_SHIFT) -> V4Index:
    """``t`` must be ``full.masked(target_year, k)``: nothing after the target year."""
    years = t.years.astype(float)
    a = _anchor(t)
    present = np.isfinite(a)
    later_present = np.cumsum(present[:, ::-1], axis=1)[:, ::-1]
    yr = np.where(present, later_present, 0)
    inw = present & (yr <= WINDOW)
    base = np.zeros_like(a)
    base[inw] = np.array(YEAR_WEIGHTS)[yr[inw] - 1]

    cnt = inw.sum(axis=1)
    asafe = np.where(inw, a, 0.0)
    mean = asafe.sum(axis=1) / np.maximum(cnt, 1)
    var = (np.where(inw, (a - mean[:, None]) ** 2, 0.0)).sum(axis=1) / np.maximum(cnt, 1)
    inter_std = np.sqrt(var)
    med = _median_of_others(a, inw)
    with np.errstate(all="ignore"):
        guard = np.clip(HUBER_K * inter_std[:, None] / np.maximum(1.0, np.abs(a - med)), HUBER_MIN, 1.0)
    ok = (inter_std[:, None] > 0) & np.isfinite(med)
    w = np.where(inw, np.where(ok, rnd(base * guard * 1e4) / 1e4, base), 0.0)

    sw = w.sum(axis=1)
    has_row = cnt > 0
    swc = np.maximum(sw, 1e-300)
    wm = (w * asafe).sum(axis=1) / swc
    wm_int = rnd(wm)
    wstd = rnd(np.sqrt((w * (asafe - wm[:, None]) ** 2 * inw).sum(axis=1) / swc))
    ym = np.broadcast_to(years[None, :], a.shape)
    swy = (w * ym).sum(axis=1)
    swyy = (w * ym * ym).sum(axis=1)
    swya = (w * ym * asafe).sum(axis=1)
    swa = (w * asafe).sum(axis=1)
    den = swyy - swy * swy / swc
    with np.errstate(all="ignore"):
        slope = np.where(den == 0, 0.0, rnd((swya - swy * swa / swc) / np.where(den == 0, 1.0, den)))
    last_year = np.where(inw, ym, -np.inf).max(axis=1)
    gap = target_year - last_year

    floor = np.maximum(SIGMA_MIN, rnd(SIGMA_K * np.power(np.maximum(wm_int, 0.0), SIGMA_GAMMA)))
    sigma_base = np.maximum(wstd, floor)

    jt = np.nonzero(t.years == target_year)[0]
    anchor_round = np.zeros(t.n, dtype=int)
    anchor_cr = np.full(t.n, np.nan)
    if len(jt):
        crT = t.cr[:, jt[0], :]
        lr = np.where(np.isfinite(crT), np.arange(1, N_ROUNDS + 1)[None, :], 0).max(axis=1)
        anchor_round = lr
        ii = np.nonzero(lr > 0)[0]
        anchor_cr[ii] = crT[ii, lr[ii] - 1]
    drift = np.array([INSEASON_LOG_DRIFT.get(k, 0.0) for k in range(N_ROUNDS + 1)])[anchor_round]
    sratio = np.array([INSEASON_SIGMA_RATIO.get(k, 0.042) for k in range(N_ROUNDS + 1)])[anchor_round]
    inseason = anchor_round >= INSEASON_MIN_ROUND

    cap = wm_int * TREND_CAP
    with np.errstate(all="ignore"):
        trend = np.clip(slope, -cap, cap) * TREND_GAP_MULT * gap
        cold_pred = rnd((wm_int + trend) * np.power(1.0 + pool_shift, gap))
        ins_pred = np.maximum(1.0, rnd(anchor_cr * np.exp(drift)))
        ins_sigma = np.maximum(1.0, rnd(anchor_cr * np.exp(drift) * sratio))
    pred = np.where(inseason, ins_pred, cold_pred)
    cold_sigma = np.where(cnt < SPARSE_YEARS, rnd(sigma_base * SIGMA_INFLATION), sigma_base)
    sigma = np.where(inseason, ins_sigma, cold_sigma)

    rm = np.full((t.n, N_ROUNDS), np.nan)
    for r in range(N_ROUNDS):
        c = t.cr[:, :, r]
        m = inw & np.isfinite(c)
        sw_r = np.where(m, w, 0.0).sum(axis=1)
        num = np.where(m, w * np.where(m, c, 0.0), 0.0).sum(axis=1)
        with np.errstate(all="ignore"):
            rm[:, r] = np.where(sw_r > 0, rnd(num / np.where(sw_r > 0, sw_r, 1.0)), np.nan)
    lr_all = t.last_round.astype(float)
    with np.errstate(all="ignore"):
        fill = np.where(sw > 0, rnd((np.where(inw, w * lr_all, 0.0)).sum(axis=1) / swc), 6.0)
    fin_win = np.where(inw, a, np.nan)
    with np.errstate(all="ignore"):
        mn = np.nanmin(fin_win, axis=1)
        mx = np.nanmax(fin_win, axis=1)

    nan = np.nan
    return V4Index(
        has_row=has_row,
        weighted_mean=np.where(has_row, wm_int, nan),
        weighted_std=np.where(has_row, wstd, nan),
        trend_slope=np.where(has_row, slope, nan),
        sigma_base=np.where(has_row, sigma_base, nan),
        sigma_effective=np.where(has_row, sigma, nan),
        predicted_closing_rank=np.where(has_row, pred, nan),
        years_of_data=np.where(has_row, cnt, 0),
        last_data_year=np.where(has_row, last_year, nan),
        min_closing_rank=np.where(has_row, mn, nan),
        max_closing_rank=np.where(has_row, mx, nan),
        round_means=rm,
        fill_round=np.where(has_row, fill, nan),
        anchor_round=anchor_round,
        anchor_closing_rank=anchor_cr,
    )
