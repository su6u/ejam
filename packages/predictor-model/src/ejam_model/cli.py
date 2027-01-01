"""
command line: build the JoSAA predictor index, or backtest the model

    ejam-build-josaa --cutoffs data/datasets/engineering/jee/josaa/cutoffs \
                     --year 2027 --out data/tools/college-predictor/josaa/predictor-index.parquet
    ejam-build-josaa --cutoffs ... --backtest 2024,2025,2026
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time

import numpy as np
import pyarrow.parquet as pq

from . import MODEL_VERSION
from .build import build, to_table
from .data import load_panel


def _seat_exists(full, seat_matrix: pathlib.Path, T: int) -> np.ndarray:
    """Keys present in the year-T seat matrix (institute, program, seat type, quota, gender)."""
    import pandas as pd  # noqa: PLC0415

    s = pd.read_parquet(seat_matrix)
    s["gender"] = s["gender"].astype(str).replace({"NA": "Gender-Neutral"})
    have = set(zip(s["institute_id"].astype(str), s["program_id"].astype(str), s["seat_type"].astype(str),
                   s["quota"].astype(str), s["gender"]))
    m = full.meta
    raw = m["raw_program_id"].astype(str)
    return np.array([
        (i, p, st, q, g) in have or (i, r, st, q, g) in have
        for i, p, r, st, q, g in zip(m["institute_id"], m["program_id"], raw, m["seat_type"], m["quota"], m["gender"])
    ])


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="ejam-build-josaa")
    ap.add_argument("--cutoffs", required=True, type=pathlib.Path)
    ap.add_argument("--year", type=int, help="prediction year (the season being forecast)")
    ap.add_argument("--out", type=pathlib.Path)
    ap.add_argument("--seat-matrix", type=pathlib.Path, help="year-T seat matrix parquet (enables cold start)")
    ap.add_argument("--rounds", type=int, help="announced number of rounds of the season (default: last season's)")
    ap.add_argument("--report", type=pathlib.Path, help="write the build report JSON here")
    ap.add_argument("--backtest", type=str, help="comma-separated holdout years (no index written)")
    args = ap.parse_args(argv)

    t0 = time.time()
    full, alias = load_panel(args.cutoffs)
    print(f"panel: {full.n} canonical keys, years {int(full.years[0])}-{int(full.years[-1])}, "
          f"{len(alias)} renamed slugs linked ({time.time() - t0:.1f}s)", flush=True)

    if args.backtest:
        from .evaluate import crps_year  # noqa: PLC0415

        for T in (int(x) for x in args.backtest.split(",")):
            r = crps_year(full, T)
            print(json.dumps(r), flush=True)
        return 0

    if args.year is None or args.out is None:
        ap.error("--year and --out are required unless --backtest is given")
    exists = _seat_exists(full, args.seat_matrix, args.year) if args.seat_matrix else None
    df, report = build(full, args.year, exists_T=exists, n_rounds_T=args.rounds)
    table = to_table(df)
    table = table.replace_schema_metadata({**(table.schema.metadata or {}), b"ejam_model": MODEL_VERSION.encode(),
                                           b"prediction_year": str(args.year).encode()})
    args.out.parent.mkdir(parents=True, exist_ok=True)
    # uncompressed: the site decodes this on every cold start, where pure-JS zstd adds ~45 ms;
    # the release tarball is compressed anyway
    pq.write_table(table, args.out, compression="none")
    report["seconds"] = round(time.time() - t0, 1)
    print(json.dumps({k: v for k, v in report.items() if k != "scale_coefficients"}), flush=True)
    if args.report:
        args.report.write_text(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
