"""
round profiles: where each round's closing rank sits relative to the season's final

rho_kj = recency-weighted mean of log(cummax_{i<=j} CR_i / final) over the key's window
seasons, shrunk toward its group (instype x category x PwD x gender pool x quota class) with
weight n_eff / (n_eff + 2); clipped to <= 0 and non-decreasing in j
round j of an N_T-round season matches round j + N_y - N_T of a past N_y-round season (round 1
matches round 1); seasons where the key is missing from the last round are scrape gaps and skipped

the index stores round_j_mean = point exp(rho_kj) and the engine shows
bar_j = max_{i<=j} F_t4((ln round_i_mean - ln r) / s) with the final's scale s; a per-round
scale did not improve accuracy
"""

from __future__ import annotations

import numpy as np

from .data import N_ROUNDS, Tensor

YW = (0.5, 0.3, 0.15, 0.05)
M0 = 2.0


def season_rounds(t: Tensor) -> dict[int, int]:
    """Number of rounds per season as observed in the data (rounds > 6 folded into 6)."""
    lr = t.last_round
    return {int(y): int(lr[:, j].max()) for j, y in enumerate(t.years) if lr[:, j].max() > 0}


def _aligned(j: int, n_y: int, n_t: int) -> int:
    return 1 if j == 1 else int(np.clip(j + n_y - n_t, 2, n_y))


def group_codes(meta) -> np.ndarray:
    st = meta["seat_type"].astype(str).to_numpy()
    pwd = np.char.find(st.astype(str), "(PwD)") >= 0
    cat = np.array([s.replace(" (PwD)", "") for s in st])
    fem = meta["gender"].astype(str).to_numpy() != "Gender-Neutral"
    qg = np.where(np.isin(meta["quota"].astype(str).to_numpy(), ["AI", "OS"]), "B", "H")
    key = np.char.add(np.char.add(meta["instype"].astype(str).to_numpy().astype(str), cat.astype(str)),
                      np.char.add(np.where(pwd, "P", "N"), np.char.add(np.where(fem, "F", "G"), qg)))
    return np.unique(key, return_inverse=True)[1]


def profiles(t: Tensor, T: int, n_rounds_T: int) -> np.ndarray:
    """rho (n, 6) for target season T from history years < T."""
    nr = season_rounds(t)
    hist = [jy for jy, y in enumerate(t.years) if y < T]
    rho = np.zeros((t.n, N_ROUNDS))
    if not hist:
        return rho
    pres = t.present[:, hist]
    rec = np.cumsum(pres[:, ::-1], axis=1)[:, ::-1]
    inw = pres & (rec <= 4)
    D = np.full((t.n, len(hist), N_ROUNDS), np.nan)
    W = np.zeros((t.n, len(hist)))
    final = t.final
    lr = t.last_round
    for c, jy in enumerate(hist):
        y = int(t.years[jy])
        n_y = nr.get(y, N_ROUNDS)
        cr = t.cr[:, jy, :]
        cm = np.fmax.accumulate(np.where(np.isfinite(cr), cr, -np.inf), axis=1)
        fin = final[:, jy]
        complete = lr[:, jy] >= n_y
        for j in range(1, n_rounds_T + 1):
            v = cm[:, _aligned(j, n_y, n_rounds_T) - 1]
            ok = inw[:, c] & complete & np.isfinite(v) & (v > 0) & np.isfinite(fin)
            D[ok, c, j - 1] = np.log(v[ok] / fin[ok])
        W[:, c] = np.where(inw[:, c], np.array(YW)[np.clip(rec[:, c] - 1, 0, 3)], 0.0)
    gc = group_codes(t.meta)
    G = int(gc.max()) + 1
    for j in range(n_rounds_T - 1):
        d = D[:, :, j]
        ok = np.isfinite(d)
        w = np.where(ok, W, 0.0)
        sw = w.sum(1)
        with np.errstate(all="ignore"):
            own = np.where(sw > 0, (w * np.nan_to_num(d)).sum(1) / np.maximum(sw, 1e-12), np.nan)
        gs = np.bincount(gc, weights=np.where(ok, d, 0).sum(1), minlength=G)
        gn = np.bincount(gc, weights=ok.sum(1), minlength=G)
        allm = float(np.where(ok, d, 0).sum() / max(ok.sum(), 1))
        gm = np.where(gn >= 30, gs / np.maximum(gn, 1), allm)[gc]
        with np.errstate(all="ignore"):
            neff = np.where(sw > 0, sw**2 / np.maximum((w**2).sum(1), 1e-12), 0.0)
        lam = neff / (neff + M0)
        rho[:, j] = np.where(np.isfinite(own), lam * own + (1 - lam) * gm, gm)
    rho = np.minimum(rho, 0.0)
    rho[:, max(n_rounds_T - 1, 0):] = 0.0
    return np.maximum.accumulate(rho, axis=1)
