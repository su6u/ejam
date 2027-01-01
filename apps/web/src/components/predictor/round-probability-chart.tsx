/**
 * the detail sheet's round-by-round chart, in its own module so recharts loads after the
 * page instead of with it
 **/

"use client";

import {
  ActiveDot,
  Area,
  Grid as AreaGrid,
  Tooltip as AreaTooltip,
  XAxis as AreaXAxis,
  YAxis as AreaYAxis,
  Dot,
  EvilAreaChart,
} from "@/components/evilcharts/charts/area-chart";
import {
  Bar,
  Grid as BarGrid,
  Tooltip as BarTooltip,
  XAxis as BarXAxis,
  YAxis as BarYAxis,
  EvilBarChart,
} from "@/components/evilcharts/charts/bar-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/chart-types";

const roundChartConfig = {
  chance: {
    label: "Chance",
    colors: {
      light: ["#525252"],
      dark: ["#d4d4d4"],
    },
  },
  unavailable: {
    label: "No data",
    colors: {
      light: ["#a3a3a3"],
      dark: ["#525252"],
    },
  },
} satisfies ChartConfig;

export type RoundChartRow = {
  round: string;
  chance: number | null;
  unavailable: number | null;
};

export function RoundProbabilityChartBody({
  isMhtCet,
  rows,
}: {
  isMhtCet: boolean;
  rows: RoundChartRow[];
}) {
  return isMhtCet ? (
    <EvilBarChart
      className="mt-3 aspect-auto h-36 w-full"
      config={roundChartConfig}
      data={rows}
      barRadius={0}
      chartProps={{
        margin: { left: 8, right: 8, top: 12, bottom: 0 },
        barCategoryGap: "28%",
      }}
    >
      <BarGrid />
      <BarXAxis dataKey="round" interval={0} />
      <BarYAxis domain={[0, 100]} hide />
      <BarTooltip />
      <Bar dataKey="chance" />
      <Bar dataKey="unavailable" variant="hatched" />
    </EvilBarChart>
  ) : (
    <EvilAreaChart
      className="mt-3 aspect-auto h-44 w-full"
      config={roundChartConfig}
      curveType="step"
      data={rows}
      chartProps={{ margin: { left: 8, right: 8, top: 12, bottom: 0 } }}
    >
      <AreaGrid />
      <AreaXAxis dataKey="round" interval={0} />
      <AreaYAxis domain={[0, 100]} hide />
      <AreaTooltip cursor={false} valueFormatter={(value) => `${value}%`} />
      <Area dataKey="chance" variant="gradient">
        <Dot variant="default" />
        <ActiveDot variant="default" />
      </Area>
    </EvilAreaChart>
  );
}
