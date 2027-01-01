"""
canonical JoSAA panel: one program identity across years as dense (key x year x round) arrays

canonical key = institute | program | degree | duration | seat_type | quota | gender
degree and duration are part of the key because B.Tech and dual-degree rows of one program id
have different cutoffs; 2016-2017 gender "NA" is gender-neutral (female-only seats began in 2018)

renamed program slugs are linked by names only, never by cutoffs, so the map carries no outcome
information: an old slug that ends at most two years before a new one starts, at the same
institute x degree x duration, links when the normalised names match, they are mutual best fuzzy
matches, or one abbreviation-expanded token set contains the other without adding a
specialisation word ("computer science" -> "computer science (AI)" is a new program)
"""

from __future__ import annotations

import difflib
import pathlib
import re
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

N_ROUNDS = 6
KEY_COLS = ["institute_id", "program_id", "degree", "duration_years", "seat_type", "quota", "gender"]
LEGACY_COLS = ["institute_id", "program_id", "seat_type", "quota", "gender"]
READ_COLS = [
    "year", "round", "institute_id", "program_id", "seat_type", "quota", "gender", "instype",
    "degree", "duration_years", "opening_rank", "closing_rank", "rank_exam",
]

_STOP = {"and", "engineering", "engg", "in", "of", "with", "the", "b", "tech", "btech"}
_EXPAND = {
    "cse": "computer science", "cs": "computer science", "ai": "artificial intelligence",
    "aiml": "artificial intelligence machine learning", "ml": "machine learning", "ds": "data science",
    "it": "information technology", "ece": "electronics communication", "eee": "electrical electronics",
    "ee": "electrical", "me": "mechanical", "ce": "civil", "iot": "internet things",
    "lntelligence": "intelligence", "intelligenece": "intelligence", "mnc": "mathematics computing",
    "maths": "mathematics", "biotech": "biotechnology",
}
_STOP_PLUS = _STOP | {
    "m", "mtech", "specialization", "specialisation", "spl", "major", "minor", "program", "programme",
    "bachelor", "integrated", "dual", "degree", "under",
}
_SPECIAL = frozenset({
    "artificial", "intelligence", "machine", "learning", "data", "analytics", "cyber", "security", "internet",
    "things", "vlsi", "robotics", "automation", "blockchain", "block", "chain", "embedded", "cloud", "computing",
    "business", "informatics", "finance", "economics", "management", "mba", "systems", "microelectronics",
    "communication",
})
_GLUE = ("science", "electrical", "electronics", "computer", "mechanical", "civil", "chemical", "materials",
         "industrial", "biosciences", "information")


def join_key(df: pd.DataFrame, cols: list[str]) -> pd.Series:
    out = df[cols[0]].astype(str)
    for c in cols[1:]:
        out = out + "|" + df[c].astype(str)
    return out


def read_cutoffs(cutoff_root: pathlib.Path, *, max_year: int | None = None) -> pd.DataFrame:
    """All year=*/round=*/cutoffs.parquet under ``cutoff_root`` (rounds > 6 folded into 6)."""
    files = sorted(cutoff_root.glob("year=*/round=*/cutoffs.parquet"))
    if not files:
        raise FileNotFoundError(f"no cutoff parquets under {cutoff_root}")
    frames = []
    for f in files:
        year = int(f.parent.parent.name.split("=")[1])
        if max_year is not None and year > max_year:
            continue
        # only the model's columns: the provenance strings (source, run id, locator) dominate memory
        names = set(pq.read_schema(f).names)
        d = pd.read_parquet(f, columns=[c for c in READ_COLS if c in names])
        if "year" not in d:
            d["year"] = year
        if "round" not in d:
            d["round"] = int(f.parent.name.split("=")[1])
        frames.append(d)
    df = pd.concat(frames, ignore_index=True)
    df = df[df["closing_rank"].notna() & (df["closing_rank"] > 0)].copy()
    df["year"] = df["year"].astype(int)
    df["round"] = np.minimum(df["round"].astype(int), N_ROUNDS)
    for c in ("institute_id", "program_id", "seat_type", "quota", "gender", "instype", "degree", "rank_exam"):
        df[c] = df[c].astype(str)
    df["instype"] = df["instype"].replace({"3IT": "IIIT"})
    df["duration_years"] = df["duration_years"].astype(int)
    return df.reset_index(drop=True)


def _norm3(slug: str) -> str:
    return re.sub(r"[^a-z0-9]", "", slug.lower()).replace("engineering", "").replace("and", "")


def _tokens(slug: str) -> tuple[str, ...]:
    return tuple(sorted(t for t in re.findall(r"[a-z]+", slug.lower()) if t not in _STOP))


def _tokens_plus(slug: str) -> frozenset:
    out: list[str] = []
    for tok in re.findall(r"[a-z]+", slug.lower()):
        for g in _GLUE:
            if tok.startswith(g) and tok != g and tok[len(g):] == "and":
                out.extend([g, "and"])
                break
        else:
            out.extend(_EXPAND.get(tok, tok).split())
    return frozenset(t for t in out if t not in _STOP_PLUS)


def _base_links(progs: list[tuple[str, frozenset]], min_ratio: float):
    cand: list[tuple[float, str, str, str]] = []
    for a, ya in progs:
        for b, yb in progs:
            if a == b or not ya or not yb or max(ya) >= min(yb) or min(yb) - max(ya) > 2:
                continue
            if _norm3(a) and _norm3(a) == _norm3(b):
                cand.append((1.0, a, b, "norm"))
            elif _tokens(a) and _tokens(a) == _tokens(b):
                cand.append((1.0, a, b, "tokens"))
            else:
                r = difflib.SequenceMatcher(None, _norm3(a), _norm3(b)).ratio()
                if r >= min_ratio:
                    cand.append((r, a, b, "fuzzy"))
    best_out: dict[str, float] = {}
    best_in: dict[str, float] = {}
    for r, a, b, _ in cand:
        best_out[a] = max(best_out.get(a, 0.0), r)
        best_in[b] = max(best_in.get(b, 0.0), r)
    return [(r, a, b, rule) for r, a, b, rule in sorted(cand, key=lambda c: -c[0])
            if not (rule == "fuzzy" and (r < best_out[a] or r < best_in[b]))]


def build_program_alias_map(long: pd.DataFrame, *, min_ratio: float = 0.9, plus: bool = True) -> pd.DataFrame:
    """Columns institute_id, degree, duration_years, program_id (raw) -> canonical_program_id.

    Chains keep pairwise-disjoint year sets; the canonical id is the most recent slug.
    """
    g = (
        long.groupby(["institute_id", "degree", "duration_years", "program_id"], observed=True)["year"]
        .agg(lambda s: frozenset(int(v) for v in s)).rename("years").reset_index()
    )
    rows = []
    for (inst, deg, dur), grp in g.groupby(["institute_id", "degree", "duration_years"], observed=True):
        progs = list(zip(grp["program_id"], grp["years"]))
        if len(progs) < 2:
            continue
        years_of = dict(progs)
        parent = {p: p for p, _ in progs}
        members = {p: {p} for p, _ in progs}

        def find(x: str) -> str:
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        def union(a: str, b: str) -> bool:
            ra, rb = find(a), find(b)
            if ra == rb:
                return False
            ya = set().union(*(years_of[m] for m in members[ra]))
            yb = set().union(*(years_of[m] for m in members[rb]))
            if ya & yb:
                return False
            parent[rb] = ra
            members[ra] |= members.pop(rb)
            return True

        for _, a, b, _ in _base_links(progs, min_ratio):
            union(a, b)
        if plus:
            # chain-level hand-off: the newest slug of chain A vs the earliest slug of chain B
            chains = []
            for root, mem in members.items():
                ys = set().union(*(years_of[m] for m in mem))
                newest = max(mem, key=lambda m: (max(years_of[m]), m))
                oldest = min(mem, key=lambda m: (min(years_of[m]), m))
                chains.append((root, min(ys), max(ys), newest, oldest))
            cands = []
            for ra, _, a_max, a_new, _ in chains:
                for rb, b_min, _, _, b_old in chains:
                    if ra == rb or not (a_max < b_min <= a_max + 2):
                        continue
                    ta, tb = _tokens_plus(a_new), _tokens_plus(b_old)
                    if len(ta & tb) >= 2 and (ta <= tb or tb <= ta) and not ((ta ^ tb) & _SPECIAL):
                        cands.append((ra, rb))
            olds = pd.Series([c[0] for c in cands], dtype=object).value_counts()
            news = pd.Series([c[1] for c in cands], dtype=object).value_counts()
            for ra, rb in cands:
                if olds[ra] == 1 and news[rb] == 1:
                    union(ra, rb)
        for mem in members.values():
            if len(mem) < 2:
                continue
            newest = max(mem, key=lambda m: (max(years_of[m]), m))
            rows.extend((inst, deg, dur, m, newest) for m in mem if m != newest)
    return pd.DataFrame(rows, columns=["institute_id", "degree", "duration_years", "program_id", "canonical_program_id"])


def canonicalise(df: pd.DataFrame, alias: pd.DataFrame | None = None) -> pd.DataFrame:
    """One row per (canonical key, year, round): max closing rank, min opening rank."""
    df = df.copy()
    df["gender"] = df["gender"].replace({"NA": "Gender-Neutral"})
    if alias is None:
        alias = build_program_alias_map(df)
    df["raw_program_id"] = df["program_id"]
    if len(alias):
        df = df.merge(alias, on=["institute_id", "degree", "duration_years", "program_id"], how="left")
        df["program_id"] = df["canonical_program_id"].fillna(df["program_id"])
        df = df.drop(columns=["canonical_program_id"])
    agg = (
        df.groupby(KEY_COLS + ["year", "round"], observed=True)
        .agg(closing_rank=("closing_rank", "max"), opening_rank=("opening_rank", "min"),
             instype=("instype", "first"), rank_exam=("rank_exam", "first"),
             raw_program_id=("raw_program_id", "first"))
        .reset_index()
    )
    agg["key_id"] = join_key(agg, KEY_COLS)
    return agg


@dataclass
class Tensor:
    keys: np.ndarray
    years: np.ndarray
    cr: np.ndarray  # (n, t, R) closing rank, NaN when absent
    orank: np.ndarray  # (n, t, R) opening rank
    meta: pd.DataFrame = field(repr=False)

    @property
    def n(self) -> int:
        return self.cr.shape[0]

    @property
    def present(self) -> np.ndarray:
        return np.isfinite(self.cr).any(axis=2)

    @property
    def last_round(self) -> np.ndarray:
        has = np.isfinite(self.cr)
        return np.where(has, np.arange(1, self.cr.shape[2] + 1)[None, None, :], 0).max(axis=2)

    @property
    def final(self) -> np.ndarray:
        lr = self.last_round
        out = np.full(lr.shape, np.nan)
        ii, jj = np.nonzero(lr > 0)
        out[ii, jj] = self.cr[ii, jj, lr[ii, jj] - 1]
        return out

    @property
    def final_or(self) -> np.ndarray:
        lr = self.last_round
        out = np.full(lr.shape, np.nan)
        ii, jj = np.nonzero(lr > 0)
        out[ii, jj] = self.orank[ii, jj, lr[ii, jj] - 1]
        return out

    @property
    def penult(self) -> np.ndarray:
        has = np.isfinite(self.cr)
        lr = self.last_round
        rounds = np.arange(1, self.cr.shape[2] + 1)[None, None, :]
        prev = np.where(has & (rounds < lr[:, :, None]), rounds, 0).max(axis=2)
        out = np.full(lr.shape, np.nan)
        ii, jj = np.nonzero(prev > 0)
        out[ii, jj] = self.cr[ii, jj, prev[ii, jj] - 1]
        return out

    def year_index(self, year: int) -> int:
        j = int(np.searchsorted(self.years, year))
        if j >= len(self.years) or self.years[j] != year:
            raise KeyError(year)
        return j

    def masked(self, target_year: int, rounds_known: int = 0) -> "Tensor":
        """Years > target removed; only rounds <= rounds_known of the target year kept."""
        keep = self.years <= target_year
        cr = self.cr[:, keep].copy()
        orank = self.orank[:, keep].copy()
        yrs = self.years[keep]
        if (yrs == target_year).any():
            jt = int(np.nonzero(yrs == target_year)[0][0])
            cr[:, jt, rounds_known:] = np.nan
            orank[:, jt, rounds_known:] = np.nan
        else:
            # forecasting a year with no data yet: append an empty target column
            cr = np.concatenate([cr, np.full((cr.shape[0], 1, N_ROUNDS), np.nan)], axis=1)
            orank = np.concatenate([orank, np.full((orank.shape[0], 1, N_ROUNDS), np.nan)], axis=1)
            yrs = np.append(yrs, target_year)
        return Tensor(keys=self.keys, years=yrs, cr=cr, orank=orank, meta=self.meta)


def build_tensor(long: pd.DataFrame) -> Tensor:
    keys = np.array(sorted(long["key_id"].unique()))
    years = np.array(sorted(long["year"].unique()), dtype=int)
    kidx = pd.Series(np.arange(len(keys)), index=keys)
    yidx = {int(y): i for i, y in enumerate(years)}
    cr = np.full((len(keys), len(years), N_ROUNDS), np.nan)
    orank = np.full_like(cr, np.nan)
    i = kidx.loc[long["key_id"].to_numpy()].to_numpy()
    j = long["year"].map(yidx).to_numpy()
    r = long["round"].to_numpy(dtype=int) - 1
    cr[i, j, r] = long["closing_rank"].to_numpy(dtype=float)
    orank[i, j, r] = long["opening_rank"].to_numpy(dtype=float)
    meta = (
        long.sort_values(["year", "round"])
        .groupby("key_id", observed=True)
        .last()[KEY_COLS + ["instype", "rank_exam", "raw_program_id"]]
        .reindex(keys)
    )
    return Tensor(keys=keys, years=years, cr=cr, orank=orank, meta=meta)


def load_panel(cutoff_root: pathlib.Path, *, max_year: int | None = None) -> tuple[Tensor, pd.DataFrame]:
    """(tensor, alias map) from the repo's cutoff parquets."""
    raw = read_cutoffs(cutoff_root, max_year=max_year)
    raw["gender"] = raw["gender"].replace({"NA": "Gender-Neutral"})
    alias = build_program_alias_map(raw)
    long = canonicalise(raw, alias)
    return build_tensor(long), alias
