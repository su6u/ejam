"""
v5 model maths and panel handling on synthetic data

    uv run --package ejam-predictor-model pytest packages/predictor-model/tests
"""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from scipy import integrate, stats

from ejam_model.base import rnd
from ejam_model.data import N_ROUNDS, build_program_alias_map, build_tensor, canonicalise
from ejam_model.rounds import profiles
from ejam_model.scale import best_constant_scale, crps_t, fit_theta, t4_cdf


def test_t4_cdf_matches_scipy():
    z = np.linspace(-8, 8, 161)
    np.testing.assert_allclose(t4_cdf(z), stats.t.cdf(z, 4), atol=1e-12)


def test_crps_closed_form_matches_numeric_integral():
    for y in (-2.0, -0.3, 0.0, 0.7, 3.0):
        num, _ = integrate.quad(lambda x: (stats.t.cdf(x, 4) - (x >= y)) ** 2, -200, 200, points=[y], limit=400)
        c, _ = crps_t(np.array([y]))
        assert c[0] == pytest.approx(num, rel=1e-4)


def test_min_crps_scale_recovers_true_scale():
    rng = np.random.default_rng(0)
    e = 0.2 * rng.standard_t(4, size=20000)
    assert best_constant_scale(e) == pytest.approx(0.2, rel=0.03)


def test_emos_fit_recovers_heteroscedastic_coefficient():
    rng = np.random.default_rng(1)
    n = 20000
    x = rng.normal(size=n)
    X = np.column_stack([np.ones(n), x])
    s = np.exp(-1.5 + 0.4 * x)
    e = s * rng.standard_t(4, size=n)
    theta = fit_theta(X, e, np.ones(n))
    assert theta[0] == pytest.approx(-1.5, abs=0.05)
    assert theta[1] == pytest.approx(0.4, abs=0.05)


def test_round_half_away_from_zero():
    np.testing.assert_array_equal(rnd([0.5, 1.5, 2.5, -0.5, 2.4]), [1, 2, 3, -1, 2])


def _rows(inst, prog, years, deg="B.Tech", dur=4, base=1000.0):
    out = []
    for y in years:
        for r in (1, 2):
            out.append(dict(year=y, round=r, institute_id=inst, program_id=prog, seat_type="OPEN", quota="AI",
                            gender="Gender-Neutral", instype="NIT", degree=deg, duration_years=dur,
                            opening_rank=base / 2, closing_rank=base * (1 + 0.05 * r), rank_exam="jee_main"))
    return out


def test_alias_links_renames_but_not_specialisations():
    df = pd.DataFrame(
        _rows("nit-x", "electrical-and-electronics-engineering", [2022, 2023, 2024, 2025])
        + _rows("nit-x", "electricaland-electronics", [2026])
        + _rows("nit-x", "computer-science", [2022, 2023, 2024, 2025])
        + _rows("nit-x", "computer-science-and-engineering-artificial-intelligence", [2026])
        + _rows("nit-x", "metallurgical-engineering-and-materials-science", [2022, 2023, 2024, 2025])
        + _rows("nit-x", "metallurgical-materials", [2026])
    )
    alias = build_program_alias_map(df)
    links = dict(zip(alias["program_id"], alias["canonical_program_id"]))
    assert links.get("electrical-and-electronics-engineering") == "electricaland-electronics"
    assert links.get("metallurgical-engineering-and-materials-science") == "metallurgical-materials"
    assert "computer-science" not in links


def test_alias_never_links_overlapping_years():
    df = pd.DataFrame(_rows("nit-x", "civil", [2022, 2023, 2024]) + _rows("nit-x", "civil-engineering", [2024, 2025]))
    assert build_program_alias_map(df).empty


def test_degrees_are_separate_programs_and_na_gender_is_neutral():
    rows = _rows("iit-x", "electrical", [2024, 2025], base=470) + _rows("iit-x", "electrical", [2024, 2025], deg="Dual B.Tech-M.Tech", dur=5, base=970)
    rows.append({**rows[0], "year": 2017, "gender": "NA"})
    df = pd.DataFrame(rows)
    df["gender"] = df["gender"].replace({"NA": "Gender-Neutral"})
    t = build_tensor(canonicalise(df, build_program_alias_map(df)))
    assert t.n == 2
    finals = np.nanmax(t.final, axis=1)
    assert sorted(finals.round()) == [round(470 * 1.1), round(970 * 1.1)]


def test_masked_hides_future_and_later_rounds_and_appends_empty_target():
    df = pd.DataFrame(_rows("nit-x", "civil", [2024, 2025, 2026]))
    t = build_tensor(canonicalise(df, build_program_alias_map(df)))
    m = t.masked(2026, 1)
    assert list(m.years) == [2024, 2025, 2026]
    assert np.isfinite(m.cr[0, 2, 0]) and not np.isfinite(m.cr[0, 2, 1])
    f = t.masked(2027, 0)
    assert list(f.years) == [2024, 2025, 2026, 2027]
    assert not np.isfinite(f.cr[0, 3]).any()
    assert f.cr.shape[2] == N_ROUNDS


def test_round_profiles_are_cumulative_and_end_at_the_final():
    df = pd.DataFrame(_rows("nit-x", "civil", [2022, 2023, 2024, 2025]))
    t = build_tensor(canonicalise(df, build_program_alias_map(df)))
    rho = profiles(t.masked(2026, 0), 2026, 2)
    assert rho[0, 0] == pytest.approx(np.log(1.05 / 1.10), abs=1e-9)
    assert (rho[:, 1:] == 0).all()
    assert (np.diff(rho, axis=1) >= -1e-12).all()
