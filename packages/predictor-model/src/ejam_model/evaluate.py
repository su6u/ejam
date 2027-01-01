"""
walk-forward check of the model against realised cutoffs

crps_log of a key = integral over log r of (P(r) - 1{r <= A})^2 within +-3.5 log units of the
key's last final cutoff before T (the realised cutoff when it has none), with
P(r) = F_t4((ln point - ln r) / s)
"""

from __future__ import annotations

import numpy as np

from .build import forecast
from .data import Tensor
from .scale import t4_cdf

STEPS = np.linspace(-3.5, 3.5, 141)
DLOG = float(STEPS[1] - STEPS[0])


def reference_rank(t: Tensor, T: int) -> np.ndarray:
    out = np.full(t.n, np.nan)
    fin = t.final
    for j in np.nonzero(t.years < T)[0]:
        out = np.where(np.isfinite(fin[:, j]), fin[:, j], out)
    return out


def crps_year(full: Tensor, T: int, exists_from_truth: bool = True) -> dict:
    j = full.year_index(T)
    actual = full.final[:, j]
    exists = np.isfinite(actual) if exists_from_truth else None
    fc = forecast(full, T, exists_T=exists)
    idx = np.nonzero(fc.covered & np.isfinite(actual))[0]
    a = actual[idx]
    ref = reference_rank(full, T)[idx]
    center = np.where(np.isfinite(ref), ref, a)
    r = center[:, None] * np.exp(STEPS)[None, :]
    lp = np.log(np.maximum(fc.point[idx], 1.0))
    p = t4_cdf((lp[:, None] - np.log(r)) / fc.log_scale[idx][:, None])
    crps = ((p - (r <= a[:, None])) ** 2).sum(1) * DLOG
    hist = fc.tier[idx] == ""
    ape = np.abs(fc.point[idx] - a) / a
    return {
        "year": T,
        "n": int(len(idx)),
        "coverage": float(len(idx) / max(np.isfinite(actual).sum(), 1)),
        "crps_log": float(crps.mean()),
        "crps_hist": float(crps[hist].mean()),
        "crps_cold": float(crps[~hist].mean()) if (~hist).any() else float("nan"),
        "w20": float(np.mean(ape <= 0.2)),
    }
