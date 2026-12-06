"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Area, AreaChart } from "recharts";
import { type ChartConfig, ChartContainer } from "../../../ui/chart";
import { Progress } from "../../../ui/progress";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../../../ui/table";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type { CloudQuery, CloudUsageLink } from "../../types";
import type { PricedUsage } from "../../utils/priced";
import { Person } from "../Person";
import { QueryStatus } from "../QueryStatus";
import { Section } from "../Section";
import { utcDays } from "./utils/utcDays";

interface UsageByPersonProps {
	Link: CloudUsageLink;
	byPerson: CloudQuery<PricedUsage>;
	period: string | undefined;
}

export function UsageByPerson({ Link, byPerson, period }: UsageByPersonProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const { dollars } = useUsageFormat();
	const items = byPerson.data?.items ?? [];
	const total = byPerson.data?.total.usageUsd ?? 0;
	const days = byPerson.data ? utcDays(byPerson.data.range) : [];
	const config = {
		value: { label: t({ message: "Usage" }) },
	} satisfies ChartConfig;

	return (
		<Section title={<Trans>By person</Trans>}>
			{!byPerson.data ? (
				<QueryStatus
					isError={byPerson.isError}
					onRetry={() => byPerson.refetch()}
				/>
			) : (
				<Table>
					<TableHeader>
						<TableRow className="hover:bg-transparent">
							<TableHead className="@2xl:w-1/4">
								<Trans>Person</Trans>
							</TableHead>
							<TableHead className="hidden w-16 @md:table-cell @2xl:w-1/4">
								<Trans>Trend</Trans>
							</TableHead>
							<TableHead className="w-14 text-right @md:w-24 @2xl:w-1/4">
								<Trans context="part of the total usage">Share</Trans>
							</TableHead>
							<TableHead className="w-20 text-right @xl:w-28 @2xl:w-1/4">
								<Trans>Usage</Trans>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{items.map((item) => {
							const share = total > 0 ? item.usageUsd / total : 0;
							const person =
								item.ref && !("status" in item.ref) ? item.ref : null;
							const usdOn = new Map(
								(item.days ?? []).map((day) => [day.day, day.usageUsd]),
							);
							return (
								<TableRow key={item.key ?? ""} className="relative">
									<TableCell className="whitespace-normal">
										{person ? (
											<Link
												to={{ view: "workspaces", period, user: person.id }}
												className="block min-w-0 after:absolute after:inset-0"
											>
												<Person
													name={person.name}
													image={person.image}
													className="font-medium"
												/>
											</Link>
										) : (
											<span className="text-muted-foreground">
												<Trans>No person recorded</Trans>
											</span>
										)}
									</TableCell>
									<TableCell className="hidden @md:table-cell">
										{usdOn.size > 0 && (
											<ChartContainer
												config={config}
												className="aspect-auto h-6 w-full"
											>
												<AreaChart
													data={days.map((day) => ({
														day,
														value: usdOn.get(day) ?? 0,
													}))}
													margin={{ top: 1, bottom: 1, left: 0, right: 0 }}
												>
													<Area
														dataKey="value"
														type="monotone"
														className="text-chart-1"
														stroke="currentColor"
														fill="currentColor"
														fillOpacity={0.2}
														strokeWidth={1.5}
														isAnimationActive={false}
													/>
												</AreaChart>
											</ChartContainer>
										)}
									</TableCell>
									<TableCell>
										<span className="flex items-center justify-end gap-2">
											<Progress
												value={share * 100}
												aria-hidden
												className="hidden h-1.5 bg-muted @md:block [&>[data-slot=progress-indicator]]:bg-chart-1"
											/>
											<span className="shrink-0 text-right text-muted-foreground tabular-nums">
												{formatNumber(share, {
													style: "percent",
													maximumFractionDigits: 0,
												})}
											</span>
										</span>
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{dollars(item.usageUsd)}
									</TableCell>
								</TableRow>
							);
						})}
					</TableBody>
				</Table>
			)}
		</Section>
	);
}
