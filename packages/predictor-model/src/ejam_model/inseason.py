"""
in-season nowcast: once rounds of season T are published, the law of each key's remaining cutoff rise

hurdle model on D = log(final / c_a), c_a the key's latest published closing rank, which has an
atom at 0 (the cutoff never moves again) and a right-skewed positive part

    P(admitted by the end | rank r) = 1                                           r <= c_a
                                    = pi(x) exp(-(log(r / c_a) / s(x))^kappa)     r > c_a

pi(x) = P(D > 0) is a ridge logistic regression; the positive part is a gamma GLM (log link) for
its mean mu(x) times a pooled law of D / mu, stored as a Weibull (kappa, lam) fitted by minimum
Cramer distance, so s = lam mu; every fit uses the previous WINDOW seasons only
each round still to come gets its own law with target log(running max CR_j / c_a); published
rounds are exact

seasons have 5-7 rounds: round 1 matches round 1 of a past season, later rounds match by the
number of rounds still to come
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

import numpy as np
from scipy import optimize

from .data import N_ROUNDS, Tensor

EPS = 1e-9
LEVELS = np.linspace(0.0, 1.0, 201)
RECENCY_W = (0.5, 0.3, 0.15, 0.05)
WINDOW = 5
LAM = 1e-2
YEAR_DECAY = 0.7
# share of this season's round k-1 -> k surprise applied to every later law
SEASON_GAMMA = 0.5
SHOCK_KAPPA = 50.0
BARS_MIN_KEYS = 150
# JoSAA rounds per season as announced (7-round seasons are folded into column 6)
SCHEDULE = {2015: 6, 2016: 6, 2017: 7, 2018: 7, 2019: 7, 2020: 6, 2021: 6, 2022: 6, 2023: 6, 2024: 5, 2025: 6,
            2026: 5}

ColdPoint = Callable[[int], np.ndarray]


def cummax_cr(cr: np.ndarray) -> np.ndarray:
    c = np.where(np.isfinite(cr), cr, -np.inf)
    m = np.maximum.accumulate(c, axis=-1)
    return np.where(np.isfinite(m), m, np.nan)


def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -30, 30)))


@dataclass
class Codes:
    inst: np.ndarray
    base: np.ndarray
    pwd: np.ndarray
    female: np.ndarray
    quota: np.ndarray
    deg: np.ndarray
    group: np.ndarray  # season-shock group: instype x category x PwD x gender pool
    n_group: int


def codes_for(meta) -> Codes:
    inst = meta["instype"].astype(str).replace({"3IT": "IIIT"}).to_numpy()
    seat = meta["seat_type"].astype(str).to_numpy()
    pwd = np.array(["PwD" in s for s in seat])
    base = np.array([s.replace(" (PwD)", "") for s in seat])
    female = meta["gender"].astype(str).str.startswith("Female").to_numpy()
    quota = meta["quota"].astype(str).to_numpy()
    degree = meta["degree"].astype(str).to_numpy()
    deg = np.where(degree == "B.Tech", 0, np.where(degree == "Dual B.Tech-M.Tech", 1,
                                                   np.where(np.isin(degree, ["B.Arch", "B.Plan", "B.Des"]), 2, 3)))
    gkey = np.char.add(np.char.add(inst.astype(str), "|"), np.char.add(base.astype(str), np.where(pwd, "|P", "|N")))
    gkey = np.char.add(gkey, np.where(female, "|F", "|G"))
    _, group = np.unique(gkey, return_inverse=True)
    return Codes(inst=inst, base=base, pwd=pwd, female=female, quota=quota, deg=deg, group=group,
                 n_group=int(group.max()) + 1)


def fit_logit(X, z, w, lam=LAM, iters=40):
    p = X.shape[1]
    beta = np.zeros(p)
    zm = np.clip(np.average(z, weights=w), 1e-3, 1 - 1e-3)
    beta[0] = np.log(zm / (1 - zm))
    R = lam * np.eye(p)
    R[0, 0] = 0.0
    for _ in range(iters):
        eta = np.clip(X @ beta, -30, 30)
        mu = 1.0 / (1.0 + np.exp(-eta))
        g = X.T @ (w * (z - mu)) - R @ beta
        H = X.T @ (X * (w * mu * (1 - mu))[:, None]) + R
        step = np.linalg.solve(H, g)
        beta += step
        if np.max(np.abs(step)) < 1e-7:
            break
    return beta


def fit_gamma(X, y, w, lam=LAM, iters=60):
    """Gamma GLM, log link, by IRLS (unit working weights)."""
    p = X.shape[1]
    beta = np.zeros(p)
    beta[0] = np.log(np.average(y, weights=w))
    R = lam * np.eye(p)
    R[0, 0] = 0.0
    XtWX = X.T @ (X * w[:, None]) + R
    for it in range(iters):
        eta = np.clip(X @ beta, -20, 5)
        mu = np.exp(eta)
        zt = eta + (y - mu) / mu
        new = np.linalg.solve(XtWX, X.T @ (w * zt))
        if np.max(np.abs(new - beta)) < 1e-7:
            beta = new
            break
        beta = 0.5 * beta + 0.5 * new if it > 30 else new
    return beta


def weighted_quantiles(v, w, levels):
    o = np.argsort(v)
    v, w = v[o], w[o]
    cw = np.cumsum(w)
    cw = (cw - 0.5 * w) / cw[-1]
    q = np.interp(levels, cw, v)
    q[0] = min(q[0], v[0])
    q[-1] = max(q[-1], v[-1])
    return np.maximum.accumulate(q)


def _shift_to_match(lp, target_rate, iters=50):
    """Intercept shift d with mean(sigmoid(lp + d)) = target_rate (bisection)."""
    lo, hi = -8.0, 8.0
    for _ in range(iters):
        mid = 0.5 * (lo + hi)
        if sigmoid(lp + mid).mean() < target_rate:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def weibull_fit(q_u: np.ndarray) -> tuple[float, float]:
    """(kappa, lam) of the Weibull closest to the empirical quantile table q_u on LEVELS in
    Cramer distance: integral of (F_W(u) - F_emp(u))^2 du."""
    top = max(float(q_u[-1]), 1e-6) * 1.5
    u = np.linspace(0.0, top, 3000)
    du = u[1] - u[0]
    fe = np.interp(u, q_u, LEVELS, left=0.0, right=1.0)

    def loss(p):
        f = 1.0 - np.exp(-(u / np.exp(p[1])) ** np.exp(p[0]))
        return float(((f - fe) ** 2).sum() * du)

    r = optimize.minimize(loss, [0.0, 0.0], method="Nelder-Mead",
                          options=dict(xatol=1e-6, fatol=1e-12, maxiter=4000))
    return float(np.exp(r.x[0])), float(np.exp(r.x[1]))


@dataclass
class DriftModel:
    """Hurdle law of D = log(target / c_a) for one (anchor round, target) pair."""

    beta_pi: np.ndarray
    beta_mu: np.ndarray
    q_u: np.ndarray  # quantiles of U = D / mu on LEVELS
    kappa: float = 1.0  # Weibull projection of the U law
    lam: float = 1.0

    def params(self, X, d_pi: float = 0.0, d_mu: float = 0.0):
        pi = sigmoid(X @ self.beta_pi + d_pi)
        mu = np.exp(np.clip(X @ self.beta_mu + d_mu, -20, 5))
        return pi, mu


def fit_core(X, D, w) -> DriftModel:
    z = (D > EPS).astype(float)
    bpi = fit_logit(X, z, w)
    pos = D > EPS
    if pos.sum() >= 30:
        bmu = fit_gamma(X[pos], D[pos], w[pos])
        mu = np.exp(np.clip(X[pos] @ bmu, -20, 5))
        q_u = weighted_quantiles(D[pos] / mu, w[pos], LEVELS)
    else:  # (almost) nobody moves
        bmu = np.zeros(X.shape[1])
        bmu[0] = np.log(0.01)
        bpi = np.zeros(X.shape[1])
        bpi[0] = -12.0
        q_u = np.linspace(0.0, 3.0, len(LEVELS))
    kappa, lam = weibull_fit(q_u)
    return DriftModel(beta_pi=bpi, beta_mu=bmu, q_u=q_u, kappa=kappa, lam=lam)


@dataclass
class Ctx:
    tm: Tensor
    T: int
    jT: int
    N_T: int
    cr: np.ndarray
    orank: np.ndarray
    cum: np.ndarray
    fin: np.ndarray
    lr: np.ndarray
    ymax: np.ndarray
    codes: Codes
    cold_point: ColdPoint
    rounds_of: dict
    cache: dict = field(default_factory=dict)

    def j(self, y: int) -> int:
        return int(np.nonzero(self.tm.years == y)[0][0])

    def n_rounds(self, y: int) -> int:
        return int(self.rounds_of.get(int(y), N_ROUNDS))

    def col(self, y: int, i: int) -> int:
        """Tensor round (1-based) of target round i (< N_T) in season y; 0 = no such round."""
        if y == self.T:
            return i
        jy = self.j(y)
        n_y = self.n_rounds(y)
        r = i if i <= 1 else i + (n_y - self.N_T)
        if i > 1 and r <= 1:
            return 0
        # an intermediate round must precede the final column (7-round seasons: column 6 = max(R6, R7))
        if r < 1 or r > min(n_y - 1, N_ROUNDS - 1) or r >= self.ymax[jy]:
            return 0
        return r

    def window(self) -> list[int]:
        return [y for y in range(self.T - WINDOW, self.T) if y >= self.tm.years.min()]

    def cold(self, y: int) -> np.ndarray:
        ck = ("cold", y)
        if ck not in self.cache:
            p = np.asarray(self.cold_point(y), dtype=float)
            self.cache[ck] = np.where(np.isfinite(p) & (p > 0), p, np.nan)
        return self.cache[ck]


def season_rounds(tm: Tensor, T: int, n_rounds_T: int | None) -> dict:
    """Rounds per season: the announced schedule, else the data (completed seasons), else 6."""
    lr = tm.last_round
    out = {int(y): int(lr[:, j].max()) for j, y in enumerate(tm.years) if y < T and lr[:, j].max() > 0}
    out.update({y: n for y, n in SCHEDULE.items()})
    out[int(T)] = int(n_rounds_T or SCHEDULE.get(int(T)) or out.get(int(T) - 1, N_ROUNDS))
    return out


# below, a and j are round numbers of season T, mapped to each past season by Ctx.col
def target(ctx: Ctx, y: int, a: int, tgt) -> np.ndarray:
    ck = ("tgt", y, a, tgt)
    if ck in ctx.cache:
        return ctx.cache[ck]
    n = ctx.cr.shape[0]
    jy = ctx.j(y)
    ca = ctx.col(y, a)
    out = np.full(n, np.nan)
    if ca and y < ctx.T:
        c = ctx.cr[:, jy, ca - 1]
        if tgt == "final":
            ok = np.isfinite(c) & (ctx.lr[:, jy] == ctx.ymax[jy])
            num = ctx.fin[:, jy]
        else:
            cj = ctx.col(y, int(tgt))
            if cj and cj > ca:
                ok = np.isfinite(c) & np.isfinite(ctx.cr[:, jy, cj - 1])
                num = ctx.cum[:, jy, cj - 1]
            else:
                ok = np.zeros(n, bool)
                num = c
        with np.errstate(all="ignore"):
            d = np.log(num / c)
        out = np.where(ok, d, np.nan)
    ctx.cache[ck] = out
    return out


def history(ctx: Ctx, y: int, a: int, tgt, H: int = 4):
    """Recency-weighted mean, zero share and count of the key's drift in seasons y-H..y-1."""
    ck = ("hist", y, a, tgt, H)
    if ck in ctx.cache:
        return ctx.cache[ck]
    n = ctx.cr.shape[0]
    vals = [target(ctx, yy, a, tgt) for yy in range(y - 1, y - H - 1, -1) if yy >= ctx.tm.years.min()]
    if not vals:
        out = (np.zeros(n), np.zeros(n), np.zeros(n, dtype=int))
    else:
        V = np.stack(vals, axis=1)
        ok = np.isfinite(V)
        rank = np.cumsum(ok, axis=1)
        w = np.where(ok, np.array(RECENCY_W + (0.0,) * 10)[np.clip(rank - 1, 0, 13)], 0.0)
        sw = w.sum(axis=1)
        Vz = np.where(ok, V, 0.0)
        with np.errstate(all="ignore"):
            hm = np.where(sw > 0, (w * Vz).sum(axis=1) / sw, 0.0)
            hz = np.where(sw > 0, (w * (ok & (np.abs(Vz) < EPS))).sum(axis=1) / sw, 0.0)
        out = (hm, hz, ok.sum(axis=1))
    ctx.cache[ck] = out
    return out


def group_mean_D(ctx: Ctx, y: int, a: int, W: int = 4) -> np.ndarray:
    ck = ("gmean", y, a, W)
    if ck in ctx.cache:
        return ctx.cache[ck]
    g = ctx.codes.group
    s = np.zeros(ctx.codes.n_group)
    c = np.zeros(ctx.codes.n_group)
    for yy in range(y - W, y):
        if yy < ctx.tm.years.min():
            continue
        d = target(ctx, yy, a, "final")
        ok = np.isfinite(d)
        s += np.bincount(g[ok], weights=d[ok], minlength=len(s))
        c += np.bincount(g[ok], minlength=len(s))
    glob = s.sum() / max(c.sum(), 1)
    gm = (s + 20 * glob) / (c + 20)
    ctx.cache[ck] = gm
    return gm


def season_shock(ctx: Ctx, y: int, a: int):
    """Round-a cutoffs of season y vs the cold forecast: per-key surprise e_i, the EB-shrunk group
    shock eta_g and the global median."""
    ck = ("shock", y, a)
    if ck in ctx.cache:
        return ctx.cache[ck]
    jy = ctx.j(y)
    ca = ctx.col(y, a)
    n = ctx.cr.shape[0]
    if not ca:
        out = (np.full(n, np.nan), np.zeros(ctx.codes.n_group), 0.0)
        ctx.cache[ck] = out
        return out
    c = ctx.cr[:, jy, ca - 1]
    pred = ctx.cold(y)
    hm, _, hn = history(ctx, y, a, "final")
    gm = group_mean_D(ctx, y, a)[ctx.codes.group]
    hshr = (hn * hm + 1.0 * gm) / (hn + 1.0)
    with np.errstate(all="ignore"):
        e = np.log(c) - (np.log(pred) - hshr)
    ok = np.isfinite(e)
    e = np.where(ok, e, np.nan)
    glob = float(np.median(e[ok])) if ok.sum() > 20 else 0.0
    g = ctx.codes.group
    eta_g = np.full(ctx.codes.n_group, glob)
    if ok.sum():
        order = np.argsort(g[ok], kind="stable")
        gs, es = g[ok][order], e[ok][order]
        bounds = np.searchsorted(gs, np.arange(ctx.codes.n_group + 1))
        for gi in range(ctx.codes.n_group):
            lo, hi = bounds[gi], bounds[gi + 1]
            if hi > lo:
                eta_g[gi] = ((hi - lo) * np.median(es[lo:hi]) + SHOCK_KAPPA * glob) / (hi - lo + SHOCK_KAPPA)
    out = (e, eta_g, glob)
    ctx.cache[ck] = out
    return out


def features(ctx: Ctx, y: int, a: int, tgt, rows: np.ndarray) -> np.ndarray:
    cd = ctx.codes
    jy = ctx.j(y)
    ca = ctx.col(y, a)
    c = ctx.cr[rows, jy, ca - 1]
    lc = np.log(c) - 8.5
    inst, base, q, deg = cd.inst[rows], cd.base[rows], cd.quota[rows], cd.deg[rows]
    cols = [np.ones(len(rows)), inst == "IIT", inst == "NIT", inst == "IIIT",
            base == "OBC-NCL", base == "SC", base == "ST", base == "EWS", cd.pwd[rows], cd.female[rows],
            q == "HS", q == "OS", ~np.isin(q, ["AI", "HS", "OS"]), deg == 1, deg == 2, deg == 3,
            lc, lc**2, lc * (inst == "IIT"), lc * cd.pwd[rows]]
    hm, hz, hn = history(ctx, y, a, tgt)
    hm, hz, hn = hm[rows], hz[rows], hn[rows]
    h1, h2 = (hn >= 1).astype(float), (hn >= 2).astype(float)
    hmc = np.clip(hm, -0.5, 1.5)
    cols += [h1, hmc, hz, hmc * h2, hz * h2]
    e, eta_g, _ = season_shock(ctx, y, a)
    s = e[rows] - eta_g[cd.group[rows]]
    sa = np.isfinite(s)
    s = np.clip(np.where(sa, s, 0.0), -1.0, 1.0)
    cols += [sa.astype(float), s, np.abs(s)]
    o = ctx.orank[rows, jy, ca - 1]
    oa = np.isfinite(o)
    one = oa & (o == c)
    with np.errstate(all="ignore"):
        sp = np.where(oa & ~one, np.clip(np.log(c / np.maximum(o, 1.0)), 0.0, 4.0), 0.0)
    cols += [one, sp, np.sqrt(sp)]
    cols += [np.full(len(rows), float(ctx.n_rounds(y) - ctx.N_T) if y != ctx.T else 0.0)]
    if a >= 2:
        cp = ctx.col(y, a - 1)
        with np.errstate(all="ignore"):
            v = np.log(c / ctx.cr[rows, jy, cp - 1]) if cp else np.full(len(rows), np.nan)
        va = np.isfinite(v)
        v = np.where(va, v, 0.0)
        cols += [va.astype(float), np.clip(v, -0.5, 1.0), (va & (np.abs(v) < EPS)).astype(float)]
        if a >= 3:
            with np.errstate(all="ignore"):
                v1 = np.log(c / ctx.cr[rows, jy, 0])
            v1a = np.isfinite(v1)
            v1 = np.where(v1a, v1, 0.0)
            cols += [v1a.astype(float), np.clip(v1, -0.5, 1.5), (v1a & (np.abs(v1) < EPS)).astype(float)]
    return np.column_stack([np.asarray(x, dtype=float) for x in cols])


def fit_drift(ctx: Ctx, a: int, tgt) -> DriftModel | None:
    ck = ("fit", a, tgt)
    if ck in ctx.cache:
        return ctx.cache[ck]
    Xs, Ds, Ws = [], [], []
    years = ctx.window()
    for y in years:
        d = target(ctx, y, a, tgt)
        rows = np.nonzero(np.isfinite(d))[0]
        if len(rows) < 50:
            continue
        Xs.append(features(ctx, y, a, tgt, rows))
        Ds.append(d[rows])
        Ws.append(np.full(len(rows), YEAR_DECAY ** (years[-1] - y)))
    m = fit_core(np.vstack(Xs), np.concatenate(Ds), np.concatenate(Ws)) if Xs else None
    ctx.cache[ck] = m
    return m


def season_shift(ctx: Ctx, k: int) -> tuple[float, float]:
    """This season's movement from round k-1 to k versus the aligned model's prediction:
    (logit shift matching the share of keys that moved, log shift of mean D / mu of movers)."""
    if k < 2 or k >= ctx.N_T:
        return 0.0, 0.0
    m = fit_drift(ctx, k - 1, k)
    if m is None:
        return 0.0, 0.0
    jT = ctx.jT
    c0 = ctx.cr[:, jT, k - 2]
    ck = ctx.cr[:, jT, k - 1]
    rows = np.nonzero(np.isfinite(c0) & np.isfinite(ck))[0]
    if len(rows) < 200:
        return 0.0, 0.0
    X = features(ctx, ctx.T, k - 1, k, rows)
    pi, mu = m.params(X)
    D = np.log(ctx.cum[rows, jT, k - 1] / c0[rows])
    moved = D > EPS
    lp = np.log(np.clip(pi, 1e-6, 1 - 1e-6) / np.clip(1 - pi, 1e-6, 1))
    d_pi = _shift_to_match(lp, moved.mean())
    d_mu = float(np.log(np.mean(D[moved] / mu[moved]))) if moved.sum() > 50 else 0.0
    return float(np.clip(d_pi, -2.0, 2.0)), float(np.clip(d_mu, -1.0, 1.0))


@dataclass
class Nowcast:
    """Per key (aligned with tensor keys). Laws are 'admitted by round j' for j = 1..6."""

    k: int  # latest published round of T
    n_rounds: int  # N_T
    anchor: np.ndarray  # latest published round per key (0 = none)
    c_anchor: np.ndarray  # its closing rank
    anchored: np.ndarray  # key gets the hurdle law
    published_max: np.ndarray  # (n, 6) running max of published closing ranks (NaN after the anchor)
    pi: np.ndarray  # (n, 6) P(cutoff by round j > c_a); NaN where not a future round
    scale: np.ndarray  # (n, 6) Weibull scale of log(cutoff_j / c_a) given it rises
    shape: np.ndarray  # (n, 6) Weibull shape
    final_pi: np.ndarray
    final_scale: np.ndarray
    final_shape: np.ndarray
    eta: np.ndarray  # season shock per key (log), for keys without a published round
    shift: tuple = (0.0, 0.0)


def nowcast(tk: Tensor, T: int, cold_point: ColdPoint, *, n_rounds_T: int | None = None) -> Nowcast | None:
    """Nowcast for season T from ``tk`` (years <= T; only the published rounds of T present).
    ``cold_point(y)`` is the cold forecast of season y's final cutoff from data before y."""
    if not (tk.years == T).any():
        return None
    jT = int(np.nonzero(tk.years == T)[0][0])
    crT = tk.cr[:, jT, :]
    has = np.isfinite(crT)
    if not has.any():
        return None
    lr = tk.last_round
    ctx = Ctx(tm=tk, T=T, jT=jT, N_T=0, cr=tk.cr, orank=tk.orank, cum=cummax_cr(tk.cr), fin=tk.final, lr=lr,
              ymax=lr.max(axis=0), codes=codes_for(tk.meta), cold_point=cold_point, rounds_of={})
    ctx.rounds_of = season_rounds(tk, T, n_rounds_T)
    ctx.N_T = ctx.n_rounds(T)
    n = tk.n
    k = int(np.nonzero(has.any(axis=0))[0].max() + 1)
    anchor = np.where(has, np.arange(1, N_ROUNDS + 1)[None, :], 0).max(axis=1)

    ka = k if has[:, k - 1].sum() > 100 else max(1, k - 1)
    _, eta_g, _ = season_shock(ctx, T, ka)
    eta = eta_g[ctx.codes.group]

    A = anchor >= 1
    c_anchor = np.where(A, crT[np.arange(n), np.maximum(anchor, 1) - 1], np.nan)
    d_pi, d_mu = season_shift(ctx, k)
    shift = (SEASON_GAMMA * d_pi, SEASON_GAMMA * d_mu)

    nan6 = lambda: np.full((n, N_ROUNDS), np.nan)  # noqa: E731
    pi6, sc6, sh6 = nan6(), nan6(), nan6()
    fpi, fsc, fsh = np.full(n, np.nan), np.full(n, np.nan), np.full(n, np.nan)
    anchored = np.zeros(n, bool)
    for a in range(1, k + 1):
        rows = np.nonzero(anchor == a)[0]
        if not len(rows):
            continue
        m = fit_drift(ctx, a, "final")
        if m is None:
            continue
        p, mu = m.params(features(ctx, T, a, "final", rows), *shift)
        fpi[rows], fsc[rows], fsh[rows] = p, mu * m.lam, m.kappa
        anchored[rows] = True
        if len(rows) < BARS_MIN_KEYS:
            continue
        for j in range(a + 1, ctx.N_T):
            mj = fit_drift(ctx, a, j)
            if mj is None:
                continue
            pj, uj = mj.params(features(ctx, T, a, j, rows), *shift)
            pi6[rows, j - 1], sc6[rows, j - 1], sh6[rows, j - 1] = pj, uj * mj.lam, mj.kappa
    # no law for the key's anchor round: its latest round is the season's last (or no past season
    # aligns with it), so the cutoff is taken as final
    settled = A & ~anchored
    fpi[settled], fsc[settled], fsh[settled] = 0.0, 1.0, 1.0
    anchored |= settled
    pub = cummax_cr(crT)
    pub = np.where(np.arange(1, N_ROUNDS + 1)[None, :] <= anchor[:, None], pub, np.nan)
    return Nowcast(k=k, n_rounds=ctx.N_T, anchor=anchor, c_anchor=c_anchor, anchored=anchored, published_max=pub,
                   pi=pi6, scale=sc6, shape=sh6, final_pi=fpi, final_scale=fsc, final_shape=fsh, eta=eta, shift=shift)


def hurdle_survival(x, pi, scale, shape):
    """P(log(cutoff / c_a) >= x): 1 for x <= 0, pi * exp(-(x / scale)^shape) above.

    Must match computeDriftProbability in packages/data engine.ts, which serves this law.
    """
    x = np.asarray(x, dtype=float)
    with np.errstate(all="ignore"):
        s = pi * np.exp(-(np.maximum(x, 0.0) / scale) ** shape)
    return np.where(x > 0, s, 1.0)


def hurdle_quantile(tau, c_a, pi, scale, shape):
    """tau-quantile of the final cutoff: c_a below the atom, c_a * exp(scale (ln(pi / (1 - tau)))^(1/shape))."""
    tau = np.asarray(tau, dtype=float)
    with np.errstate(all="ignore"):
        x = scale * np.log(np.maximum(pi / np.maximum(1.0 - tau, 1e-12), 1.0)) ** (1.0 / shape)
    return np.where(tau <= 1.0 - pi, c_a, c_a * np.exp(x))
