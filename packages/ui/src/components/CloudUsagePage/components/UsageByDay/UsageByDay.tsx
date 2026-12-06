"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "../../../ui/chart";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type { CloudUsage } from "../../types";
import { billingDays } from "../../utils/billingDay";
import { Section } from "../Section";

const TICK_STEP_DAYS = 5;
/** No tick on the last bars, where its label would run past the chart's edge. */
const LAST_TICK_GAP_DAYS = 2;
/** Up to this many days, every day has a label. */
const EVERY_DAY_MAX_DAYS = 7;

interface UsageByDayProps {
	usage: CloudUsage;
	title: ReactNode;
	/** The billing day (Pacific) the chart counts as today; days after it have no value. */
	today: string;
}

export function UsageByDay({ usage, title, today }: UsageByDayProps) {
	const { t } = useLingui();
	const { formatCurrency, formatDate, formatNumber } = useFormat();
	const { amount, dollars } = useUsageFormat();
	const isPriced = usage.total.usageUsd !== null;
	const byDay = new Map(usage.items.map((item) => [item.key, item]));
	const data = billingDays(usage.range).map((day) => {
		const item = byDay.get(day);
		const value = (isPriced ? item?.usageUsd : item?.gbHours) ?? 0;
		return { day, value: day > today ? null : value };
	});
	const everyDay = data.length <= EVERY_DAY_MAX_DAYS;
	const ticks = data
		.filter(
			(_, i) =>
				everyDay ||
				(i % TICK_STEP_DAYS === 0 && i < data.length - LAST_TICK_GAP_DAYS),
		)
		.map((item) => item.day);
	const config = {
		value: { label: t({ message: "Usage" }) },
	} satisfies ChartConfig;
	const formatDay = (day: string) =>
		formatDate(new Date(`${day}T00:00:00Z`), {
			month: "short",
			day: "numeric",
			timeZone: "UTC",
		});

	return (
		<Section
			title={
				isPriced ? (
					title
				) : (
					<>
						{title}{" "}
						<span className="font-normal text-muted-foreground">
							<Trans>GB-hours</Trans>
						</span>
					</>
				)
			}
		>
			<ChartContainer config={config} className="aspect-auto h-44 w-full">
				<BarChart data={data} margin={{ left: 0, right: 0, top: 4 }}>
					<CartesianGrid vertical={false} />
					<XAxis
						dataKey="day"
						tickLine={false}
						axisLine={false}
						ticks={ticks}
						interval={everyDay ? 0 : "preserveStart"}
						minTickGap={8}
						tickFormatter={formatDay}
					/>
					<YAxis
						width={48}
						tickLine={false}
						axisLine={false}
						tickFormatter={(value: number) =>
							isPriced
								? formatCurrency(value, "USD", {
										minimumFractionDigits: 0,
										maximumFractionDigits: 0,
									})
								: formatNumber(value, { maximumFractionDigits: 0 })
						}
					/>
					<ChartTooltip
						content={(props) =>
							props.payload?.[0]?.value == null ? null : (
								<ChartTooltipContent
									active={props.active}
									payload={props.payload}
									label={props.label}
									labelFormatter={(_, payload) =>
										formatDay(payload[0]?.payload.day)
									}
									formatter={(value) =>
										isPriced
											? dollars(Number(value))
											: amount({ usd: null, gbHours: Number(value) })
									}
								/>
							)
						}
					/>
					<Bar
						dataKey="value"
						className="text-chart-1"
						fill="currentColor"
						radius={2}
					/>
				</BarChart>
			</ChartContainer>
			<p className="text-muted-foreground text-xs">
				<Trans>Days are in Pacific time.</Trans>
			</p>
		</Section>
	);
}
