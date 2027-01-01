"""
2025 and 2026 backtest on the real cutoffs, with the rename map's token-containment links
only when "plus" is given

    PYTHONPATH=packages/predictor-model/src python3 packages/predictor-model/tests/parity_backtest.py [plus]
"""

from __future__ import annotations

import pathlib
import sys
import time

from ejam_model import data as D
from ejam_model.evaluate import crps_year

ROOT = pathlib.Path(__file__).resolve().parents[3]
CUT = ROOT / "data" / "datasets" / "engineering" / "jee" / "josaa" / "cutoffs"


def main(plus: bool):
    t0 = time.time()
    raw = D.read_cutoffs(CUT)
    raw["gender"] = raw["gender"].replace({"NA": "Gender-Neutral"})
    alias = D.build_program_alias_map(raw, plus=plus)
    full = D.build_tensor(D.canonicalise(raw, alias))
    print(f"plus={plus}: keys {full.n}, links {len(alias)} ({time.time() - t0:.1f}s)", flush=True)
    for T in (2025, 2026):
        print(crps_year(full, T), f"({time.time() - t0:.1f}s)", flush=True)


if __name__ == "__main__":
    main(len(sys.argv) > 1 and sys.argv[1] == "plus")
