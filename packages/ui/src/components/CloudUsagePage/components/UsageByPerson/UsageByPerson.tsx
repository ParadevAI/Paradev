"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Area, AreaChart } from "recharts";
import { Section } from "../../../Section";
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
import type { CloudQuery, CloudUsage, CloudUsageLink } from "../../types";
import type { Priced } from "../../utils/priced";
import { Person } from "../Person";
import { QueryStatus } from "../QueryStatus";
import { utcDays } from "./utils/utcDays";

interface UsageByPersonProps {
	Link: CloudUsageLink;
	byPerson: CloudQuery<Priced<CloudUsage>>;
	period: string | undefined;
}

export function UsageByPerson({ Link, byPerson, period }: UsageByPersonProps) {
	const { t } = useLingui();
	const { formatNumber } = useFormat();
	const { dollars } = useUsageFormat();
	const items = byPerson.data?.items ?? [];
	const total = byPerson.data?.total.gbHours ?? 0;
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
							<TableHead className="w-1/5">
								<Trans>Person</Trans>
							</TableHead>
							<TableHead className="w-1/5">
								<Trans>Trend</Trans>
							</TableHead>
							<TableHead className="w-1/5">
								<Trans context="part of the total usage">Share</Trans>
							</TableHead>
							<TableHead className="w-1/5 text-right">
								<Trans>Workspaces</Trans>
							</TableHead>
							<TableHead className="w-1/5 text-right">
								<Trans>Usage</Trans>
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{items.map((item) => {
							const share = total > 0 ? item.gbHours / total : 0;
							const person =
								item.ref && !("status" in item.ref) ? item.ref : null;
							const gbHoursOn = new Map(
								(item.days ?? []).map((day) => [day.day, day.gbHours]),
							);
							return (
								<TableRow key={item.key ?? ""} className="relative">
									<TableCell>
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
									<TableCell>
										{gbHoursOn.size > 0 && (
											<ChartContainer
												config={config}
												className="aspect-auto h-6 w-32"
											>
												<AreaChart
													data={days.map((day) => ({
														day,
														value: gbHoursOn.get(day) ?? 0,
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
										<span className="flex items-center gap-2">
											<Progress
												value={share * 100}
												aria-hidden
												className="h-1.5 w-24 shrink-0 bg-muted [&>[data-slot=progress-indicator]]:bg-chart-1"
											/>
											<span className="shrink-0 text-muted-foreground tabular-nums">
												{formatNumber(share, {
													style: "percent",
													maximumFractionDigits: 0,
												})}
											</span>
										</span>
									</TableCell>
									<TableCell className="text-right tabular-nums">
										{item.workspaces !== null && formatNumber(item.workspaces)}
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
