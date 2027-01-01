"""
in-season nowcast tests on synthetic panels

    uv run --package ejam-predictor-model pytest packages/predictor-model/tests
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from ejam_model.data import build_program_alias_map, build_tensor, canonicalise
from ejam_model.inseason import LEVELS, hurdle_quantile, hurdle_survival, nowcast, weibull_fit


def test_hurdle_law_is_one_at_or_below_the_anchor_and_matches_its_quantile():
    pi, scale, shape = 0.6, 0.08, 1.4
    assert hurdle_survival(-0.1, pi, scale, shape) == 1.0
    assert hurdle_survival(0.0, pi, scale, shape) == 1.0
    assert hurdle_survival(1e-9, pi, scale, shape) == pytest.approx(pi, rel=1e-6)
    for tau in (0.45, 0.6, 0.9, 0.99):  # above the atom (mass 1 - pi = 0.4 at the anchor)
        q = hurdle_quantile(tau, 1000.0, pi, scale, shape)
        assert hurdle_survival(np.log(q / 1000.0), pi, scale, shape) == pytest.approx(1 - tau, rel=1e-6)
    assert hurdle_quantile(0.3, 1000.0, pi, scale, shape) == 1000.0


def test_weibull_projection_recovers_an_exact_weibull():
    kappa, lam = 1.7, 1.1
    q = lam * (-np.log1p(-np.clip(LEVELS, 0, 1 - 1e-9))) ** (1 / kappa)
    k_hat, l_hat = weibull_fit(np.maximum.accumulate(q))
    assert k_hat == pytest.approx(kappa, rel=0.02)
    assert l_hat == pytest.approx(lam, rel=0.02)


def _season_panel(rng, years=range(2030, 2039), n_keys=240, move_p=0.6, move_mean=0.12):
    """Two-round seasons: final = round 1 * exp(D), D = 0 w.p. 1 - move_p, else Exp(move_mean).
    Years after the hard-coded JoSAA schedule, so round counts come from the data (2)."""
    rows = []
    base = np.exp(rng.uniform(np.log(800), np.log(60000), n_keys))
    for y in years:
        level = base * np.exp(rng.normal(0, 0.05, n_keys))
        moved = rng.random(n_keys) < move_p
        d = np.where(moved, rng.exponential(move_mean, n_keys), 0.0)
        for i in range(n_keys):
            common = dict(year=y, institute_id=f"nit-{i % 12}", program_id=f"prog-{i // 12}", seat_type="OPEN",
                          quota="AI", gender="Gender-Neutral", instype="NIT", degree="B.Tech", duration_years=4,
                          rank_exam="jee_main")
            c1 = round(level[i])
            rows.append({**common, "round": 1, "opening_rank": c1 // 3, "closing_rank": c1})
            rows.append({**common, "round": 2, "opening_rank": c1 // 3, "closing_rank": max(c1, round(c1 * np.exp(d[i])))})
    return pd.DataFrame(rows)


def test_nowcast_learns_the_share_of_movers_and_their_size():
    rng = np.random.default_rng(3)
    df = _season_panel(rng)
    t = build_tensor(canonicalise(df, build_program_alias_map(df)))
    tk = t.masked(2038, 1)
    cold = {}

    def cold_point(y):  # last season's final cutoff
        if y not in cold:
            j = int(np.nonzero(tk.years == y)[0][0])
            cold[y] = tk.final[:, j - 1]
        return cold[y]

    nc = nowcast(tk, 2038, cold_point, n_rounds_T=2)
    assert nc is not None and nc.k == 1 and nc.n_rounds == 2
    assert nc.anchored.all() and (nc.anchor == 1).all()
    assert np.nanmean(nc.final_pi) == pytest.approx(0.6, abs=0.08)
    # mean rise of movers: scale * Gamma(1 + 1 / shape) ~ 0.12
    from scipy.special import gamma

    mean_rise = np.nanmean(nc.final_scale * gamma(1 + 1 / nc.final_shape))
    assert mean_rise == pytest.approx(0.12, rel=0.25)
    # published round 1 is known exactly; round 2 (the final) is still to come
    np.testing.assert_allclose(nc.published_max[:, 0], tk.cr[:, -1, 0])
    assert np.isnan(nc.published_max[:, 1]).all()


def test_published_rounds_of_female_rows_include_the_gender_neutral_cutoff():
    from ejam_model.build import published_union

    nan = np.nan
    published = np.array([
        [1000.0, 1100.0, nan, nan, nan, nan],  # 0: female-only, sibling 1
        [1500.0, 1400.0, nan, nan, nan, nan],  # 1: gender-neutral
        [900.0, nan, nan, nan, nan, nan],      # 2: female-only, no sibling
    ])
    out = published_union(published, np.array([0, 1, 2]), np.array([1, -1, -1]))
    np.testing.assert_array_equal(out[0, :2], [1500.0, 1400.0])
    np.testing.assert_array_equal(out[1, :2], [1500.0, 1400.0])
    assert out[2, 0] == 900.0 and np.isnan(out[2, 1])
    assert np.isnan(out[0, 2:]).all()


def test_nowcast_is_none_before_the_season():
    rng = np.random.default_rng(4)
    df = _season_panel(rng, years=range(2030, 2034), n_keys=60)
    t = build_tensor(canonicalise(df, build_program_alias_map(df)))
    assert nowcast(t.masked(2034, 0), 2034, lambda y: np.full(t.n, 1000.0)) is None
