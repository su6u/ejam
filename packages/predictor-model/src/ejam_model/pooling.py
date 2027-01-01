"""
sibling pooling across the seat pools of one program, and cold start for keys without history

program = institute | program | degree | duration; pool = category | PwD | gender pool | quota
class, quota class B = AI or OS; the base pool is OPEN|N|G|B

log cutoffs of a program's pools sit on stable offset lines relative to its base pool level L,
    f_pool(L) = a_c + b_c (L - 8),  c = (pool, instype),  f_base = 0
fitted by Huber IRLS over the last five seasons and shrunk toward the pool-wide line with weight
n / (n + 50), plus an institute x pool deviation delta learnt from the institute's other programs
each key implies a base level for its program; the leave-one-out weighted mean over the
program's other keys gives the sibling forecast
    sib_k = L^(-k) (1 + b_k) + a_k - 8 b_k + delta_k
    point_k = own_k + lambda_c clip(sib_k - own_k, -1, 1)
with lambda_c in [0, 1] per (years of history x OPEN / other / PwD), a Huber slope of the past
seasons' errors on the same gap

cold start: the program's level from its keys with history (tier A), else an additive ridge
model over rank exam x instype, institute, branch and degree (tier B known institute, tier C
new institute), plus a per tier x PwD median bias from the previous three seasons
"""

from __future__ import annotations

import numpy as np
import pandas as pd

from .base import v4_index
from .data import Tensor

X0 = 8.0
BASE_POOL = "OPEN|N|G|B"
BACK_LAMBDA = 5
BACK_BIAS = 3
KAPPA_DELTA = 3.0
MIN_CELL = 50


def pool_frame(meta: pd.DataFrame) -> pd.DataFrame:
    m = meta.reset_index(drop=True).copy()
    m["prog"] = m["institute_id"] + "|" + m["program_id"] + "|" + m["degree"] + "|" + m["duration_years"].astype(str)
    m["pwd"] = m["seat_type"].str.contains("PwD", regex=False)
    m["cat"] = m["seat_type"].str.replace(" (PwD)", "", regex=False)
    m["female"] = m["gender"].str.startswith("Female")
    m["qrel"] = np.where(m["quota"].isin(["AI", "OS"]), "B", m["quota"])
    m["pool"] = m["cat"] + "|" + np.where(m["pwd"], "P", "N") + "|" + np.where(m["female"], "F", "G") + "|" + m["qrel"]
    m["is_base"] = m["pool"] == BASE_POOL
    m["grp"] = m["instype"]
    m["prog_code"] = pd.factorize(m["prog"])[0]
    return m


def huber_line(x, y, c=1.345, iters=30):
    w = np.ones_like(y)
    X = np.stack([np.ones_like(x), x], 1)
    beta = np.array([np.median(y), 0.0])
    for _ in range(iters):
        WX = X * w[:, None]
        try:
            beta_new = np.linalg.solve(X.T @ WX + 1e-6 * np.eye(2), WX.T @ y)
        except np.linalg.LinAlgError:
            break
        r = y - X @ beta_new
        s = 1.4826 * np.median(np.abs(r - np.median(r))) + 1e-6
        u = np.abs(r) / (c * s)
        w = np.where(u <= 1, 1.0, 1.0 / u)
        done = np.allclose(beta_new, beta, atol=1e-6)
        beta = beta_new
        if done:
            break
    r = y - X @ beta
    s = 1.4826 * np.median(np.abs(r - np.median(r)))
    return float(beta[0]), float(beta[1]), float(s)


def base_level_by_year(pm: pd.DataFrame, la: np.ndarray) -> np.ndarray:
    pc = pm["prog_code"].to_numpy()
    isb = pm["is_base"].to_numpy()
    n, H = la.shape
    P = pc.max() + 1
    out = np.full((n, H), np.nan)
    for j in range(H):
        v = la[:, j]
        ok = isb & np.isfinite(v)
        s = np.bincount(pc[ok], weights=v[ok], minlength=P)
        c = np.bincount(pc[ok], minlength=P)
        with np.errstate(all="ignore"):
            m = np.where(c > 0, s / np.maximum(c, 1), np.nan)
        out[:, j] = m[pc]
    return out


class PoolOffsets:
    def __init__(self, pm: pd.DataFrame, fin_hist: np.ndarray, years_back: int = 5, min_n: int = 30, kappa: float = 50.0):
        n, H = fin_hist.shape
        cols = np.arange(max(0, H - years_back), H)
        with np.errstate(all="ignore"):
            la = np.log(fin_hist[:, cols])
        B = base_level_by_year(pm, la)
        d = la - B
        x = B - X0
        is_base = pm["is_base"].to_numpy()
        ok = np.isfinite(d) & np.isfinite(x) & ~is_base[:, None]
        rows, cc = np.nonzero(ok)
        df = pd.DataFrame({"pool": pm["pool"].to_numpy()[rows], "grp": pm["grp"].to_numpy()[rows],
                           "d": d[rows, cc], "x": x[rows, cc]})
        self.fit_pool, self.fit_cell = {}, {}
        for pool, g in df.groupby("pool"):
            if len(g) >= min_n:
                self.fit_pool[pool] = huber_line(g["x"].to_numpy(), g["d"].to_numpy())
        for (pool, grp), g in df.groupby(["pool", "grp"]):
            if len(g) >= min_n:
                a, b, s = huber_line(g["x"].to_numpy(), g["d"].to_numpy())
                if pool in self.fit_pool:
                    a0, b0, s0 = self.fit_pool[pool]
                    w = len(g) / (len(g) + kappa)
                    a, b, s = w * a + (1 - w) * a0, w * b + (1 - w) * b0, w * s + (1 - w) * s0
                self.fit_cell[(pool, grp)] = (a, b, s)

    def _one(self, pool, grp):
        if pool == BASE_POOL:
            return (0.0, 0.0, 0.0)
        v = self.fit_cell.get((pool, grp)) or self.fit_pool.get(pool)
        if v is not None:
            return v
        cat, pw, gen, q = pool.split("|")
        parts = []
        if cat != "OPEN":
            parts.append(f"{cat}|N|G|B")
        if pw == "P":
            parts.append("OPEN|P|G|B")
        if gen == "F":
            parts.append("OPEN|N|F|B")
        if q != "B":
            parts.append(f"OPEN|N|G|{q}")
        a = b = s2 = 0.0
        for p in parts:
            v = self.fit_cell.get((p, grp)) or self.fit_pool.get(p)
            if v is None:
                return (np.nan, np.nan, np.nan)
            a, b, s2 = a + v[0], b + v[1], s2 + v[2] ** 2
        return (a, b, float(np.sqrt(s2) * 1.2))

    def params(self, pm: pd.DataFrame):
        cells = pm[["pool", "grp"]].drop_duplicates()
        vals = np.array([self._one(p, g) for p, g in zip(cells["pool"], cells["grp"])])
        cells = cells.assign(a=vals[:, 0], b=vals[:, 1], s=vals[:, 2])
        m = pm[["pool", "grp"]].merge(cells, on=["pool", "grp"], how="left")
        return m["a"].to_numpy(), m["b"].to_numpy(), m["s"].to_numpy()


def implied_level(y, a, b):
    return (y - a + b * X0) / (1 + b)


def from_level(L, a, b):
    return L * (1 + b) + a - b * X0


def loo_level(L, w, use, pc):
    P = pc.max() + 1
    wu = np.where(use, w, 0.0)
    Lu = np.where(use, L, 0.0)
    sw = np.bincount(pc, weights=wu, minlength=P)
    swl = np.bincount(pc, weights=wu * Lu, minlength=P)
    nk = np.bincount(pc, weights=use.astype(float), minlength=P)
    sw_o = sw[pc] - wu
    swl_o = swl[pc] - wu * Lu
    n_o = nk[pc] - use
    with np.errstate(all="ignore"):
        Lo = np.where((n_o >= 1) & (sw_o > 0), swl_o / sw_o, np.nan)
    return Lo, n_o


def pool_weight(pm, nobs=None, pwd_ratio: float = 4.0):
    w = np.where(pm["pwd"].to_numpy(), 1.0 / pwd_ratio, 1.0)
    if nobs is not None:
        w = w * np.clip(nobs, 1, 4) / 4.0
    return w


def inst_pool_dev(pm, fin_hist, a, b, *, years_back: int = 5, kappa: float = 3.0, loo_program: bool = True):
    n, H = fin_hist.shape
    cols = np.arange(max(0, H - years_back), H)
    with np.errstate(all="ignore"):
        la = np.log(fin_hist[:, cols])
    B = base_level_by_year(pm, la)
    r = (la - B) - (a[:, None] + b[:, None] * (B - X0))
    r = np.clip(r, -1.0, 1.0)
    ok = np.isfinite(r) & ~pm["is_base"].to_numpy()[:, None]
    S = np.where(ok, r, 0.0).sum(1)
    N = ok.sum(1).astype(float)
    ip = pd.factorize(pm["institute_id"] + "#" + pm["pool"])[0]
    S_ip = np.bincount(ip, weights=S)
    N_ip = np.bincount(ip, weights=N)
    S_o, N_o = (S_ip[ip] - S, N_ip[ip] - N) if loo_program else (S_ip[ip], N_ip[ip])
    delta = np.where(pm["is_base"].to_numpy(), 0.0, S_o / (N_o + kappa))
    return delta, N_o


def sib_estimate(pm, own_lp, use, w, a, b, delta=None):
    adj = np.zeros(len(own_lp)) if delta is None else np.nan_to_num(delta)
    Lk = implied_level(own_lp - adj, a, b)
    u = use & np.isfinite(Lk) & np.isfinite(a)
    Lo, n_o = loo_level(Lk, w, u, pm["prog_code"].to_numpy())
    sib = np.where(np.isfinite(a) & np.isfinite(Lo), from_level(Lo, a, b) + adj, np.nan)
    return sib, n_o


def additive_levels(df: pd.DataFrame, lam_inst=1.0, lam_pid=3.0, lam_deg=3.0, iters=25):
    """Weighted ridge backfitting L = mu_grp + a_inst + b_{grp#pid} + g_deg."""
    d = df.copy()
    mu = {g: float(np.average(x["L"], weights=x["w"])) for g, x in d.groupby("grp")}
    d["r"] = d["L"] - d["grp"].map(mu)
    d["pidk"] = d["grp"] + "#" + d["pid"]
    bp = pd.Series(0.0, index=d["pidk"].unique())
    gd = pd.Series(0.0, index=d["deg"].unique())
    w = d["w"]
    ai = pd.Series(0.0, index=d["inst"].unique())
    for _ in range(iters):
        res = d["r"] - d["pidk"].map(bp) - d["deg"].map(gd)
        ai = (res * w).groupby(d["inst"]).sum() / (w.groupby(d["inst"]).sum() + lam_inst)
        res = d["r"] - d["inst"].map(ai) - d["deg"].map(gd)
        bp = (res * w).groupby(d["pidk"]).sum() / (w.groupby(d["pidk"]).sum() + lam_pid)
        res = d["r"] - d["inst"].map(ai) - d["pidk"].map(bp)
        gd = (res * w).groupby(d["deg"]).sum() / (w.groupby(d["deg"]).sum() + lam_deg)
    res = d["r"] - d["inst"].map(ai) - d["deg"].map(gd)
    bpid_any = (res * w).groupby(d["pid"]).sum() / (w.groupby(d["pid"]).sum() + lam_pid)

    def predict(inst, pid, deg, grp):
        base = pd.Series(grp).map(mu).to_numpy(dtype=float)
        a_ = pd.Series(inst).map(ai)
        b_ = pd.Series([g + "#" + p for g, p in zip(grp, pid)]).map(bp)
        b_ = b_.fillna(pd.Series(pid).map(bpid_any))
        g_ = pd.Series(deg).map(gd).fillna(0.0)
        return base + a_.fillna(0.0).to_numpy() + b_.fillna(0.0).to_numpy() + g_.to_numpy(), a_.notna().to_numpy()

    return predict


def cold_point(pm, fin_hist, own_lp, own_cov, last_year, T, exists_T, *, kappa=3.0, recent=3, lam=(1.0, 3.0, 3.0)):
    """Raw log point and tier ("A"/"B"/"C") for keys that exist in T without history."""
    hist = np.isfinite(fin_hist).any(1)
    new = exists_T & ~hist
    a, b, _ = PoolOffsets(pm, fin_hist).params(pm)
    delta, _ = inst_pool_dev(pm, fin_hist, a, b, kappa=kappa, loo_program=False)
    pc = pm["prog_code"].to_numpy()
    use = own_cov & (last_year >= T - recent) & np.isfinite(own_lp) & np.isfinite(a)
    Lk = implied_level(own_lp - delta, a, b)
    w = np.where(use, pool_weight(pm), 0.0)
    P = pc.max() + 1
    sw = np.bincount(pc, weights=w, minlength=P)
    swl = np.bincount(pc, weights=np.where(use, w * Lk, 0.0), minlength=P)
    with np.errstate(all="ignore"):
        Lp_prog = np.where(sw > 0, swl / sw, np.nan)
    Lp = Lp_prog[pc]
    first = pd.Series(np.arange(len(pc))).groupby(pc).first().to_numpy()
    progs = pm.iloc[first]
    okp = np.isfinite(Lp_prog[progs["prog_code"].to_numpy()])
    pr = progs[okp]
    tier = np.full(len(pc), "", dtype=object)
    if not len(pr):
        return np.full(len(pc), np.nan), tier
    df = pd.DataFrame({
        "L": Lp_prog[pr["prog_code"].to_numpy()], "w": np.minimum(sw[pr["prog_code"].to_numpy()], 4.0),
        "inst": pr["institute_id"].to_numpy(), "pid": pr["program_id"].to_numpy(),
        "deg": (pr["degree"] + "|" + pr["duration_years"].astype(str)).to_numpy(),
        "grp": (pr["rank_exam"] + "|" + pr["instype"]).to_numpy(),
    })
    predict = additive_levels(df, *lam)
    need = new & ~np.isfinite(Lp)
    L_hat = Lp.copy()
    known_inst = np.zeros(len(pc), dtype=bool)
    if need.any():
        sub = pm.loc[need]
        La, ki = predict(sub["institute_id"].to_numpy(), sub["program_id"].to_numpy(),
                         (sub["degree"] + "|" + sub["duration_years"].astype(str)).to_numpy(),
                         (sub["rank_exam"] + "|" + sub["instype"]).to_numpy())
        L_hat[need] = La
        known_inst[need] = ki
    tier[new & np.isfinite(Lp)] = "A"
    tier[need & known_inst] = "B"
    tier[need & ~known_inst] = "C"
    lp = np.where(new & np.isfinite(a) & np.isfinite(L_hat), from_level(L_hat, a, b) + delta, np.nan)
    tier[~np.isfinite(lp)] = ""
    return lp, tier


def _huber_slope(x, e, ridge=1.0, iters=15, c=1.345):
    w = np.ones(len(e))
    beta = 0.0
    for _ in range(iters):
        beta = float((w * x * e).sum() / ((w * x * x).sum() + ridge))
        r = e - beta * x
        s = 1.4826 * np.median(np.abs(r)) + 1e-6
        u = np.abs(r) / (c * s)
        w = np.where(u <= 1, 1.0, 1.0 / u)
    return beta


class Location:
    """Pooled point forecasts for any year y <= target of ``full`` (each from data < y only)."""

    def __init__(self, full: Tensor):
        self.t = full
        self.pm = pool_frame(full.meta)
        self.pwd = self.pm["pwd"].to_numpy()
        self.is_open = (self.pm["cat"] == "OPEN").to_numpy() & ~self.pwd
        self._parts: dict = {}
        self._cold: dict = {}

    def actual(self, y: int):
        if (self.t.years == y).any():
            v = self.t.final[:, self.t.year_index(y)]
            return v if np.isfinite(v).any() else None
        return None

    def parts(self, T: int) -> dict:
        if T in self._parts:
            return self._parts[T]
        tq = self.t.masked(T, 0)
        j = int(np.searchsorted(tq.years, T))
        idx = v4_index(tq, T)
        cov = idx.has_row & np.isfinite(idx.predicted_closing_rank)
        own = np.where(cov, np.log(np.maximum(idx.predicted_closing_rank, 1.0)), np.nan)
        nobs = np.where(cov, idx.years_of_data, 0).astype(int)
        fin_h = tq.final[:, :j]
        pres = np.isfinite(fin_h)
        last_j = np.where(pres, np.arange(j)[None, :], -1).max(1)
        last_year = np.where(last_j >= 0, tq.years[np.maximum(last_j, 0)], -1)
        a, b, _ = PoolOffsets(self.pm, fin_h).params(self.pm)
        delta, _ = inst_pool_dev(self.pm, fin_h, a, b, kappa=KAPPA_DELTA)
        use = cov & (last_year >= T - 3)
        sib, _ = sib_estimate(self.pm, own, use, pool_weight(self.pm, nobs), a, b, delta)
        p = {"own": own, "cov": cov, "nobs": nobs, "last_year": last_year, "sib": sib, "fin_h": fin_h, "v4": idx}
        self._parts[T] = p
        return p

    def cells(self, nobs):
        return (np.clip(nobs, 1, 4) - 1) + 4 * np.where(self.pwd, 2, np.where(self.is_open, 0, 1))

    def lambdas(self, T: int) -> dict:
        X, E, G = [], [], []
        for Tb in range(T - BACK_LAMBDA, T):
            if Tb <= int(self.t.years[0]):
                continue
            act = self.actual(Tb)
            if act is None:
                continue
            p = self.parts(Tb)
            ok = p["cov"] & np.isfinite(act)
            X.append(np.clip(np.nan_to_num(p["sib"] - p["own"]), -1, 1)[ok])
            E.append(np.clip(np.log(act[ok]) - p["own"][ok], -1, 1))
            G.append(self.cells(p["nobs"])[ok])
        lam = {}
        if X:
            X, E, G = np.concatenate(X), np.concatenate(E), np.concatenate(G)
            for c in np.unique(G):
                m = G == c
                if m.sum() >= MIN_CELL:
                    lam[int(c)] = float(np.clip(_huber_slope(X[m], E[m]), 0.0, 1.0))
        return lam

    def hist_point(self, T: int):
        p = self.parts(T)
        lam = self.lambdas(T)
        lv = np.array([lam.get(int(c), 0.0) for c in self.cells(p["nobs"])])
        d = np.clip(np.nan_to_num(p["sib"] - p["own"]), -1, 1)
        return np.where(p["cov"], p["own"] + lv * d, np.nan)

    def cold(self, T: int, exists_T: np.ndarray | None):
        """(log point, tier) for keys existing in T without history; backtest years use realised existence."""
        key = (T, None if exists_T is None else int(np.asarray(exists_T).sum()))
        if key in self._cold:
            return self._cold[key]
        p = self.parts(T)
        if exists_T is None:
            act = self.actual(T)
            if act is None:
                return None, None
            exists_T = np.isfinite(act)
        lp, tier = cold_point(self.pm, p["fin_h"], p["own"], p["cov"], p["last_year"], T, np.asarray(exists_T, bool))
        self._cold[key] = (lp, tier)
        return lp, tier

    def cold_bias(self, T: int) -> dict:
        E, G = [], []
        for Tb in range(T - BACK_BIAS, T):
            if Tb <= int(self.t.years[0]) + 1:
                continue
            act = self.actual(Tb)
            if act is None:
                continue
            lp, tier = self.cold(Tb, None)
            if lp is None:
                continue
            m = (tier != "") & np.isfinite(lp) & np.isfinite(act)
            E.append(np.log(act[m]) - lp[m])
            G.append(np.char.add(tier[m].astype(str), np.where(self.pwd[m], "P", "N")))
        if not E:
            return {}
        E, G = np.concatenate(E), np.concatenate(G)
        return {g: float(np.median(E[G == g])) for g in np.unique(G) if (G == g).sum() >= 20}

    def point(self, T: int, exists_T: np.ndarray | None = None):
        """(log point, covered, tier) for year T. ``exists_T`` switches on cold start for T."""
        lp = self.hist_point(T)
        p = self.parts(T)
        covered = p["cov"].copy()
        tier = np.full(len(lp), "", dtype=object)
        if exists_T is not None or self.actual(T) is not None:
            clp, ctier = self.cold(T, exists_T)
            if clp is not None:
                bias = self.cold_bias(T)
                g = np.char.add(ctier.astype(str), np.where(self.pwd, "P", "N"))
                cb = np.array([bias.get(x, 0.0) for x in g])
                cold = (ctier != "") & np.isfinite(clp) & ~p["cov"]
                lp = np.where(cold, clp + cb, lp)
                covered |= cold
                tier = np.where(cold, ctier, "")
        return lp, covered, tier
