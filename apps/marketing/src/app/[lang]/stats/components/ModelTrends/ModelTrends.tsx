"use client";

import { useLingui } from "@lingui/react/macro";
import { formatDate, formatPercent } from "@superset/i18n/format";
import {
	type ChartConfig,
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
} from "@superset/ui/chart";
import { useMemo, useState } from "react";
import {
	Area,
	AreaChart,
	CartesianGrid,
	Line,
	LineChart,
	XAxis,
	YAxis,
} from "recharts";
import { PillTabs } from "@/app/[lang]/components/PillTabs";
import type { ModelTrends as ModelTrendsData } from "@/app/[lang]/utils/fetchLeaderboard";
import { type TrendView, toChartData } from "./utils/toChartData";

const STACK_TICKS = [0, 0.25, 0.5, 0.75, 1];

interface LineDotProps {
	index: number;
	cx?: number;
	cy?: number;
	stroke?: string;
	points: Array<{ value?: unknown }>;
}

// With connectNulls off, a week between two hidden weeks has no segment to draw.
function isolatedDot({ index, cx, cy, stroke, points }: LineDotProps) {
	const isolated =
		points[index]?.value != null &&
		points[index - 1]?.value == null &&
		points[index + 1]?.value == null;
	return (
		<circle
			key={index}
			cx={cx}
			cy={cy}
			r={isolated ? 3 : 0}
			fill={stroke}
			stroke="none"
		/>
	);
}

export function ModelTrends({ trends }: { trends: ModelTrendsData }) {
	const { t, i18n } = useLingui();
	const [view, setView] = useState<TrendView>("tokens");
	const data = useMemo(() => toChartData(trends, view), [trends, view]);
	const minDevelopers = trends.minDevelopers;

	const config = Object.fromEntries(
		data.series.map((series) => [
			series.key,
			{
				label: series.model ?? t({ message: "Other" }),
				color: series.color,
			},
		]),
	) satisfies ChartConfig;

	const weekTick = (value: number) =>
		formatDate(
			value,
			{ month: "short", day: "numeric", timeZone: "UTC" },
			i18n.locale,
		);
	const percentTick = (value: number) =>
		formatPercent(value, { maximumFractionDigits: 0 }, i18n.locale);

	const axes = [
		<CartesianGrid key="grid" vertical={false} strokeDasharray="3 3" />,
		<XAxis
			key="x"
			dataKey="week"
			type="number"
			scale="time"
			domain={["dataMin", "dataMax"]}
			tickLine={false}
			axisLine={false}
			fontSize={11}
			minTickGap={48}
			tickFormatter={weekTick}
		/>,
		<YAxis
			key="y"
			tickLine={false}
			axisLine={false}
			width={40}
			fontSize={11}
			domain={view === "tokens" ? [0, 1] : [0, "auto"]}
			ticks={view === "tokens" ? STACK_TICKS : undefined}
			tickFormatter={percentTick}
		/>,
		<ChartTooltip
			key="tooltip"
			cursor={{ stroke: "var(--border)" }}
			content={
				<ChartTooltipContent
					labelFormatter={(_, payload) => {
						const week = payload?.[0]?.payload?.week;
						if (typeof week !== "number") return "";
						const formatted = formatDate(
							week,
							{
								month: "long",
								day: "numeric",
								year: "numeric",
								timeZone: "UTC",
							},
							i18n.locale,
						);
						return t`Week of ${formatted}`;
					}}
					formatter={(value, name, item) => (
						<div className="flex w-full items-center gap-2">
							<span
								className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
								style={{ background: item.color }}
							/>
							<span className="flex-1 text-muted-foreground">
								{config[String(name)]?.label ?? name}
							</span>
							<span className="font-mono tabular-nums text-foreground">
								{typeof value === "number"
									? formatPercent(value, undefined, i18n.locale)
									: value}
							</span>
						</div>
					)}
				/>
			}
		/>,
		<ChartLegend
			key="legend"
			content={
				<ChartLegendContent className="flex-wrap justify-start gap-x-4 gap-y-1.5 text-xs [&>div]:whitespace-nowrap" />
			}
		/>,
	];

	return (
		<div className="space-y-4">
			<PillTabs
				label={t({ message: "Show" })}
				value={view}
				options={[
					{ id: "tokens", label: t({ message: "Share of tokens" }) },
					{
						id: "developers",
						label: t({ message: "Share of developers" }),
					},
				]}
				onChange={setView}
			/>

			{data.rows.length === 0 ? (
				<p className="py-12 text-center text-sm text-muted-foreground">
					{t({ message: "Not enough data yet" })}
				</p>
			) : (
				<ChartContainer
					config={config}
					className="aspect-auto h-[320px] w-full min-w-0"
				>
					{view === "tokens" ? (
						<AreaChart data={data.rows} margin={{ left: 0, right: 12, top: 8 }}>
							{axes}
							{data.series.map((series) => (
								<Area
									key={series.key}
									dataKey={series.key}
									stackId="share"
									type="linear"
									stroke="none"
									fill={series.color}
									fillOpacity={series.model ? 0.85 : 0.25}
									isAnimationActive={false}
								/>
							))}
						</AreaChart>
					) : (
						<LineChart data={data.rows} margin={{ left: 0, right: 12, top: 8 }}>
							{axes}
							{data.series.map((series) => (
								<Line
									key={series.key}
									dataKey={series.key}
									type="linear"
									stroke={series.color}
									strokeWidth={2}
									dot={isolatedDot}
									connectNulls={false}
									isAnimationActive={false}
								/>
							))}
						</LineChart>
					)}
				</ChartContainer>
			)}

			<p className="text-xs text-muted-foreground">
				{t`Complete weeks only, from developers on the public leaderboard. A model with fewer than ${minDevelopers} developers in a week is not shown on its own for that week.`}
			</p>
		</div>
	);
}
