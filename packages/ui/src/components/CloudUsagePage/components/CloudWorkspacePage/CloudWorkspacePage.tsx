"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { machineSpec } from "@superset/shared/billing";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import type { ReactNode } from "react";
import { Section } from "../../../Section";
import { Alert, AlertDescription, AlertTitle } from "../../../ui/alert";
import { Empty, EmptyDescription, EmptyHeader } from "../../../ui/empty";
import { Skeleton } from "../../../ui/skeleton";
import { FAILURE_REASONS } from "../../constants";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type {
	CloudBoots,
	CloudPages,
	CloudPeriod,
	CloudPeriods,
	CloudQuery,
	CloudRange,
	CloudUsage,
	CloudUsageLink,
	CloudUsageTarget,
	WorkspacePaging,
} from "../../types";
import { periodParam } from "../../utils/periodParam";
import { pricedPages, pricedQuery } from "../../utils/priced";
import { workspaceOf } from "../../utils/workspaceOf";
import { ROWS_PER_PAGE } from "../../utils/workspacesFilters";
import { PageHeader } from "../PageHeader";
import { PeriodPicker } from "../PeriodPicker";
import { Person } from "../Person";
import { QueryStatus } from "../QueryStatus";
import { StatusBadge } from "../StatusBadge";
import { BootsTable } from "./components/BootsTable";

const DEFAULT_ROWS = ROWS_PER_PAGE[0];

interface CloudWorkspacePageProps {
	Link: CloudUsageLink;
	periods: CloudQuery<CloudPeriods>;
	period: CloudPeriod | CloudRange | undefined;
	workspaceId: string;
	navigate: (to: CloudUsageTarget) => void;
	/** The workspace's one usage row in the period. */
	workspace: CloudQuery<CloudUsage>;
	/** The workspace's usage over all time, for its name when the period has no row. */
	allTime: CloudQuery<CloudUsage>;
	boots: CloudPages<CloudBoots>;
	paging: WorkspacePaging;
	/** Where the app can open the workspace. */
	openWorkspace?: (workspaceId: string) => ReactNode;
	/** The billing day (Pacific) the picker counts as today; the current one by default. */
	today?: string;
}

export function CloudWorkspacePage({
	Link,
	periods,
	period,
	workspaceId,
	navigate,
	workspace: unpriced,
	allTime,
	boots: unpricedBoots,
	paging,
	openWorkspace,
	today,
}: CloudWorkspacePageProps) {
	const query = pricedQuery(unpriced);
	const boots = pricedPages(unpricedBoots);
	const { i18n } = useLingui();
	const { formatNumber } = useFormat();
	const { dollars } = useUsageFormat();
	const param = periodParam(periods.data?.items, period);
	const row = query.data?.items[0];
	const workspace = row ? workspaceOf(row) : null;
	const picker = periods.data && (
		<PeriodPicker
			periods={periods.data.items}
			period={period}
			today={today}
			onChange={(id) =>
				navigate({
					view: "workspace",
					workspaceId,
					period: id,
					rows: paging.rows,
				})
			}
		/>
	);
	const crumbs = [
		{
			label: <Trans>Cloud usage</Trans>,
			to: { view: "overview", period: param } as const,
		},
		{
			label: <Trans>Workspaces</Trans>,
			to: { view: "workspaces", period: param } as const,
		},
	];

	if (!row || !workspace) {
		const known = allTime.data?.items[0];
		const ref = known ? workspaceOf(known) : null;
		return (
			<div className="space-y-6">
				<PageHeader
					Link={Link}
					crumbs={crumbs}
					title={
						ref ? (
							ref.name
						) : allTime.data || allTime.isError ? (
							<Trans>Workspace</Trans>
						) : (
							<>
								<Skeleton
									aria-hidden
									className="inline-block h-7 w-48 align-middle"
								/>
								<span className="sr-only">
									<Trans>Loading…</Trans>
								</span>
							</>
						)
					}
					current={ref ? ref.name : <Trans>Workspace</Trans>}
					badge={ref && <StatusBadge workspace={ref} />}
					period={picker}
				/>
				{periods.data && query.data ? (
					<Empty>
						<EmptyHeader>
							<EmptyDescription>
								<Trans>This workspace has no usage in this period.</Trans>
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<QueryStatus
						isError={periods.isError || query.isError}
						onRetry={() =>
							periods.isError ? periods.refetch() : query.refetch()
						}
					/>
				)}
			</div>
		);
	}

	const size = i18n._(MACHINE_SIZE_NAMES[workspace.size]);
	const memory = formatNumber(machineSpec(workspace.size).memoryGb);
	const tiles = [
		{
			key: "usage",
			label: <Trans>Usage</Trans>,
			value: dollars(row.usageUsd),
		},
		{
			key: "hours",
			label: <Trans>Billed hours</Trans>,
			value: formatNumber(row.hours, { maximumFractionDigits: 0 }),
		},
		{
			key: "boots",
			label: <Trans>Boots</Trans>,
			value: formatNumber(row.boots),
		},
	];

	return (
		<div className="space-y-6">
			<div className="space-y-2">
				<PageHeader
					Link={Link}
					crumbs={crumbs}
					title={workspace.name}
					badge={<StatusBadge workspace={workspace} />}
					actions={openWorkspace?.(workspace.id)}
					period={picker}
				/>
				<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
					{workspace.owner && (
						<Person name={workspace.owner.name} image={workspace.owner.image} />
					)}
					{workspace.owner && <span aria-hidden>·</span>}
					<span>
						<Trans>
							{size}, {memory} GB
						</Trans>
					</span>
				</div>
			</div>
			{workspace.failure && (
				<Alert variant="destructive">
					<AlertTitle>
						<Trans>Could not start.</Trans>
					</AlertTitle>
					<AlertDescription>
						{i18n._(FAILURE_REASONS[workspace.failure.reason])}
					</AlertDescription>
				</Alert>
			)}
			<dl className="grid grid-cols-3 gap-3">
				{tiles.map((tile) => (
					<div key={tile.key} className="space-y-1">
						<dt className="text-sm text-muted-foreground">{tile.label}</dt>
						<dd className="text-2xl font-semibold tabular-nums">
							{tile.value}
						</dd>
					</div>
				))}
			</dl>
			<Section title={<Trans>Boots</Trans>}>
				<BootsTable
					pages={boots}
					rowCount={row.boots}
					page={(paging.page ?? 1) - 1}
					onPage={(next) =>
						navigate({
							view: "workspace",
							workspaceId,
							period: param,
							rows: paging.rows,
							page: next === 0 ? undefined : next + 1,
						})
					}
					rows={paging.rows ?? DEFAULT_ROWS}
					onRows={(rows) =>
						navigate({
							view: "workspace",
							workspaceId,
							period: param,
							rows: rows === DEFAULT_ROWS ? undefined : rows,
						})
					}
				/>
			</Section>
		</div>
	);
}
