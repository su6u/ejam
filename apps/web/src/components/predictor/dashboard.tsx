/**
 * desktop predictor workspace — results table and selected-program drawer
 **/

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  countClientHiddenLongShots,
  hasOnlyClientHiddenLongShots,
  withClientHiddenLongShotMetadata,
} from "@/components/predictor/long-shot-visibility";
import { usePredictor } from "@/components/predictor/predictor-context";
import { programKey } from "@/components/predictor/program-key";
import {
  applyResultsFilters,
  EMPTY_RESULTS_FILTERS,
} from "@/components/predictor/results-filter-logic";
import { applyResultsSearch } from "@/components/predictor/results-search-logic";
import {
  applyResultsSort,
  type ResultsSortKey,
} from "@/components/predictor/results-sort-logic";
import { useSidebar } from "@/components/ui/sidebar";
import {
  type PredictorDisplayProgram,
  supportedSortModes,
} from "@/lib/predictor-adapters";
import { CollegeDetailSheet } from "./college-detail-sheet";
import { EmptyState, ErrorState, LoadingState } from "./empty-state";
import { preloadRoundProbabilityChartWhenIdle } from "./lazy-round-probability-chart";
import { ResultsTable } from "./results-table";

/** Stable identities so memos downstream are not invalidated by empty defaults. */
const EMPTY_PROGRAMS: PredictorDisplayProgram[] = [];
const EMPTY_WARNINGS: string[] = [];

export function Dashboard() {
  const {
    state,
    query,
    rankInputRef,
    filters,
    setFilters,
    sortBy,
    setSortBy,
    searchQuery,
    setSearchQuery,
  } = usePredictor();
  const { isMobile, setOpenMobile } = useSidebar();
  const [selected, setSelected] = useState<PredictorDisplayProgram | null>(
    null,
  );
  const [sheetOpen, setSheetOpen] = useState(false);

  const programs = query.data?.programs ?? EMPTY_PROGRAMS;
  const serverManaged = query.data?.resultMode === "server-paged";
  const apiMetadata = query.data?.jeeResult?.metadata;
  const apiFilters = apiMetadata?.active_filters;
  const includeAll = state.include_all;
  const predictorExamId = state.predictorExamId;
  const warnings = query.data?.metadata.warnings ?? EMPTY_WARNINGS;

  const clientHiddenLongShots = useMemo(
    () =>
      serverManaged ? 0 : countClientHiddenLongShots(programs, includeAll),
    [serverManaged, programs, includeAll],
  );
  const hasResults = useMemo(
    () =>
      serverManaged ||
      (programs.length > 0 &&
        !hasOnlyClientHiddenLongShots(programs, includeAll)),
    [serverManaged, programs, includeAll],
  );
  // the detail sheet's chart module, fetched while idle so a first click finds it loaded
  useEffect(() => {
    if (hasResults) return preloadRoundProbabilityChartWhenIdle();
  }, [hasResults]);
  const metadata = useMemo(
    () => withClientHiddenLongShotMetadata(apiMetadata, clientHiddenLongShots),
    [apiMetadata, clientHiddenLongShots],
  );
  // filter -> search -> sort is the most expensive work on this screen, so it reruns only
  // when its own inputs change, not on drawer or rank-input state
  const filteredPrograms = useMemo(() => {
    if (serverManaged) return programs;
    return applyResultsSort(
      applyResultsSearch(
        applyResultsFilters(programs, filters, includeAll),
        searchQuery,
      ),
      sortBy,
      apiFilters,
    );
  }, [
    serverManaged,
    programs,
    filters,
    includeAll,
    searchQuery,
    sortBy,
    apiFilters,
  ]);
  const hasActiveResultControls =
    searchQuery.trim().length > 0 ||
    filters.instituteTypes.size > 0 ||
    filters.bands.size > 0;

  const selectedId = selected ? programKey(selected) : null;
  const sortModes = useMemo(
    () => supportedSortModes(predictorExamId),
    [predictorExamId],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset drawer when the result identity changes
  useEffect(() => {
    setSheetOpen(false);
    setSelected(null);
  }, [state.exam, state.counselling, query.resultKey]);

  // query.trigger/loadMore get a new identity on every render, so the handlers
  // below read the newest render's values through a ref instead of closing over
  // them — otherwise every memoised child would re-render on every keystroke.
  const latestRef = useRef({ query, state, rankInputRef });
  useEffect(() => {
    latestRef.current = { query, state, rankInputRef };
  });

  const handleShowLongShots = useCallback(() => {
    const latest = latestRef.current;
    latest.state.setIncludeAll(true);
    const flushedRank =
      latest.rankInputRef.current?.flush() ?? latest.state.rank;
    void latest.query.trigger(flushedRank, { include_all: true });
  }, []);
  const handleLoadMore = useCallback(() => {
    void latestRef.current.query.loadMore();
  }, []);
  const handleSelect = useCallback((program: PredictorDisplayProgram) => {
    setSelected(program);
    setSheetOpen(true);
  }, []);
  const handleClearFilters = useCallback(() => {
    setFilters(EMPTY_RESULTS_FILTERS);
    setSearchQuery("");
  }, [setFilters, setSearchQuery]);
  const handleOpenSetup = useMemo(
    () =>
      isMobile && query.data === null ? () => setOpenMobile(true) : undefined,
    [isMobile, query.data, setOpenMobile],
  );

  const middle = renderMiddle({
    isLoading: query.isLoading,
    error: query.error,
    hasResults,
    hasPredicted: query.data !== null,
    exam: state.exam,
    metadata,
    includeAll: state.include_all,
    onShowLongShots: handleShowLongShots,
    onOpenSetup: handleOpenSetup,
    programs,
    filteredPrograms,
    sortBy,
    onSortChange: setSortBy,
    searchQuery,
    onSearchChange: setSearchQuery,
    selectedId,
    provenance: query.provenance,
    warnings,
    serverManaged,
    totalRows: query.data?.metadata.displayedPrograms ?? programs.length,
    isUpdating: query.isUpdating,
    resultKey: query.resultKey,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    nextPageError: query.nextPageError,
    onLoadMore: handleLoadMore,
    supportedSortModes: sortModes,
    onSelect: handleSelect,
    onClearFilters: handleClearFilters,
    hasActiveFilters: hasActiveResultControls,
    hiddenRows: query.data?.metadata.hiddenPrograms ?? 0,
  });

  return (
    <div className="h-[calc(100dvh-7rem)] min-h-0 w-full min-w-0 bg-border p-px">
      <div className="h-full min-h-0 min-w-0">{middle}</div>

      <CollegeDetailSheet
        program={selected}
        open={sheetOpen}
        onOpenChange={(next) => {
          setSheetOpen(next);
          if (!next) {
            setTimeout(() => setSelected(null), 150);
          }
        }}
      />
    </div>
  );
}

function renderMiddle({
  isLoading,
  error,
  hasResults,
  hasPredicted,
  exam,
  metadata,
  includeAll,
  onShowLongShots,
  onOpenSetup,
  programs,
  filteredPrograms,
  sortBy,
  onSortChange,
  searchQuery,
  onSearchChange,
  selectedId,
  provenance,
  onSelect,
  onClearFilters,
  warnings,
  supportedSortModes,
  serverManaged,
  totalRows,
  isUpdating,
  resultKey,
  hasNextPage,
  isFetchingNextPage,
  nextPageError,
  onLoadMore,
  hasActiveFilters,
  hiddenRows,
}: {
  isLoading: boolean;
  error: string | null;
  hasResults: boolean;
  hasPredicted: boolean;
  exam: import("@/hooks/use-predictor-state").ExamType;
  metadata?: import("@ejam/data/college-predictor").CollegePredictionResult["metadata"];
  includeAll: boolean;
  onShowLongShots: () => void;
  onOpenSetup?: () => void;
  programs: PredictorDisplayProgram[];
  filteredPrograms: PredictorDisplayProgram[];
  sortBy: ResultsSortKey;
  onSortChange: (next: ResultsSortKey) => void;
  searchQuery: string;
  onSearchChange: (next: string) => void;
  selectedId: string | null;
  provenance: import("@ejam/data").PredictionProvenance | null;
  onSelect: (p: PredictorDisplayProgram) => void;
  onClearFilters: () => void;
  warnings: string[];
  supportedSortModes: readonly ResultsSortKey[];
  serverManaged: boolean;
  totalRows: number;
  isUpdating: boolean;
  resultKey: string;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  nextPageError: string | null;
  onLoadMore: () => void;
  hasActiveFilters: boolean;
  hiddenRows: number;
}) {
  if (error) return <ErrorState message={error} provenance={provenance} />;
  if (!hasResults) {
    if (isLoading) return <LoadingState provenance={provenance} />;
    return (
      <EmptyState
        exam={exam}
        hasPredicted={hasPredicted}
        metadata={metadata}
        includeAll={includeAll}
        onShowLongShots={onShowLongShots}
        onOpenSetup={onOpenSetup}
        provenance={provenance}
      />
    );
  }

  return (
    <ResultsTable
      rows={filteredPrograms}
      allRows={programs}
      sortBy={sortBy}
      onSortChange={onSortChange}
      searchQuery={searchQuery}
      onSearchChange={onSearchChange}
      selectedId={selectedId}
      onSelect={onSelect}
      onClearFilters={onClearFilters}
      hasActiveFilters={hasActiveFilters}
      hiddenRows={includeAll ? 0 : hiddenRows}
      onShowLongShots={onShowLongShots}
      provenance={provenance}
      warnings={warnings}
      supportedSortModes={supportedSortModes}
      serverManaged={serverManaged}
      totalRows={totalRows}
      isUpdating={isUpdating}
      resultKey={resultKey}
      hasNextPage={hasNextPage}
      isFetchingNextPage={isFetchingNextPage}
      nextPageError={nextPageError}
      onLoadMore={onLoadMore}
    />
  );
}
