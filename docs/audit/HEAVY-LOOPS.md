# Heavy loops — Grok 4.5 High Fast only (EXTREME)

## Before every run

1. Picker → **Cursor Grok 4.5** → **High** → **Fast ON**
2. Agents: `.cursor/agents/grok-fast-researcher.md`, `grok-fast-worker.md`
3. Dedicated audit branch; Cloud Automation if lid closed
4. Maximize parallel Task waves + deep full-file reads

## SAFETY (non-negotiable)

```
SAFETY (non-negotiable):
- Work ONLY on the current git branch. Never checkout main/master.
- Never merge. Never rebase onto main. Never push to main/master.
- Commits on this branch only. Push to origin ONLY as this feature branch if needed.
- Open Draft PRs only if useful — never merge, never enable auto-merge.
- Do not ask me mid-loop. Keep working theme after theme.
- When you would normally "stop and report", instead: write a full report to the audit markdown file, then immediately start the next unchecked theme.
- Final human report: ONLY when I say "report" or "approve". Until then, keep burning useful work and logging everything to the audit file.
- MODEL LOCK: Cursor Grok 4.5 High Fast only for parent + all Task children (`grok-fast-researcher` / `grok-fast-worker` / `cursor-grok-4.5-high-fast`). No Auto/Composer/Claude/GPT/Fable. If a child would use another model, abort and respawn on Grok Fast.
```

## EXTREME MODE

```
EXTREME MODE (non-negotiable):
- Every tick ≥16–24 L1 Grok Fast Task subagents. Waves: A→B→C→D.
- NESTED SUBAGENTS (mandatory): every L1 MUST spawn 2–4 L2 Task children (Grok Fast only). L2 may spawn L3 leaves. Max depth 3 (parent → child → grandchild). Target dozens–100+ agent runs/tick.
- Living bibliography docs/audit/ejam-research-bibliography.md → **5000+ unique verified sources** campaign-wide (JoSAA/CET/counseling docs, NIRF, academic ranking/prediction papers, TypeScript/monorepo best practices, turbo/biome docs, statistical calibration literature, data-quality papers, official Maharashtra CET / JoSAA PDFs, GitHub issues from similar predictors). Deduplicate by URL. Fetch/verify — no hallucinated citations.
- Full-file / full-doc reads. Long evidence dumps. Never skim. Nested children roll evidence up to L1 → loop parent.
- If quality checklist empties early, keep bibliography + predictor research waves until 5000+ sources.
```

## Loop E1 — EXTREME monorepo quality + research

```
SAFETY (non-negotiable):
- Work ONLY on the current git branch. Never checkout main/master.
- Never merge. Never rebase onto main. Never push to main/master.
- Commits on this branch only. Push to origin ONLY as this feature branch if needed.
- Open Draft PRs only if useful — never merge, never enable auto-merge.
- Do not ask me mid-loop. Keep working theme after theme.
- When you would normally "stop and report", instead: write a full report to the audit markdown file, then immediately start the next unchecked theme.
- Final human report: ONLY when I say "report" or "approve". Until then, keep burning useful work and logging everything to the audit file.
- MODEL LOCK: Cursor Grok 4.5 High Fast only for parent + all Task children (`grok-fast-researcher` / `grok-fast-worker` / `cursor-grok-4.5-high-fast`). No Auto/Composer/Claude/GPT/Fable.

EXTREME MODE: ≥16–24 L1 Grok Fast/tick; EACH L1 nests 2–4 L2 (Grok Fast); L2 may nest L3; max depth 3; Wave A→B→C→D; bibliography → 5000+.

NESTING RULE for every L1 prompt:
"You are L1 on Grok Fast only. Before concluding, spawn 2–4 Task children (grok-fast-researcher / grok-fast-worker / cursor-grok-4.5-high-fast). L2 should spawn 2 L3 leaves when leads are rich. Roll evidence up. No non-Grok models."

/loop until docs/audit/ejam-quality.md checklist empty AND pnpm typecheck green AND docs/audit/ejam-research-bibliography.md ≥5000 unique verified sources:

Each tick:
1. Pick unchecked area OR bibliography mega-wave if checklist ahead of sources
2. WAVE A — 12× L1 grok-fast-researcher (+ nests each): code graph, dead exports, dupes, deps, types, docs drift, similar predictors, data lineage, turbo waste, biome debt, test gaps, package leaks
3. WAVE B — 8× L1 deepeners (+ nests): top leads + external source fetches
4. WAVE C — 3× L1 workers (+ nests for alternate fixes/tests)
5. WAVE D — 2× L1 synthesizers (+ nested bibliography scrapers): ejam-quality.md + ≥50–200 new verified sources
6. typecheck/lint; continue immediately

Do not stop for human summary unless user says "report" or "approve".
```

## Loop E2 — EXTREME predictor science

```
SAFETY + MODEL LOCK + EXTREME MODE (same). Bibliography shares docs/audit/ejam-research-bibliography.md (still targeting 5000+).

/loop until docs/audit/predictor.md has no open P0/P1 AND bibliography still advancing toward 5000+:

Each tick: Wave A 12 L1 (+ 2–4 L2 nests each) + Wave B 8 L1 (+ nests) + Wave C 3 L1 workers (+ nests) + Wave D 2 L1 (+ nests). Max depth 3. All Grok Fast.
Prove with test or backtest. Continue without waiting for human.
```

## Cloud (lid closed)

- Every 1–2h, Grok 4.5 Fast, Draft PR only, Memories ON
- Prompt: SAFETY + EXTREME + E1 body
