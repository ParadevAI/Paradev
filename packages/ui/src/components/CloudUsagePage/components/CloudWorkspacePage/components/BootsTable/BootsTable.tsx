"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import { useEffect } from "react";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../../../../../ui/table";
import { useUsageFormat } from "../../../../hooks/useUsageFormat";
import type { CloudBoots, CloudPages, WorkspacesRows } from "../../../../types";
import { Pager } from "../../../Pager";
import { QueryStatus } from "../../../QueryStatus";
import { ToneBadge } from "../../../ToneBadge";
import { END_BADGES } from "./constants";
import { bootEnd } from "./utils/bootEnd";

interface BootsTableProps {
	pages: CloudPages<CloudBoots>;
	/** Boots across every page. */
	rowCount: number;
	/** The page the URL asks for, 0-based. */
	index: number;
	onPage: (index: number) => void;
	rows: WorkspacesRows;
	onRows: (rows: WorkspacesRows) => void;
}

export function BootsTable({
	pages,
	rowCount,
	index: asked,
	onPage,
	rows,
	onRows,
}: BootsTableProps) {
	const { i18n } = useLingui();
	const { formatDateTime, formatList, formatNumber } = useFormat();
	const { amount } = useUsageFormat();
	const loaded = pages.data?.pages ?? [];
	const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
	const pageCount = Math.max(1, Math.ceil(rowCount / rows));
	// Pages are cursor pages: a page from the URL is reached by loading the pages before it, up to the last page there is.
	const wanted = Math.min(asked, pageCount - 1);
	const walking = !pages.isError && wanted >= loaded.length && hasNextPage;
	useEffect(() => {
		if (walking && !isFetchingNextPage) fetchNextPage();
	}, [walking, isFetchingNextPage, fetchNextPage]);
	const index = Math.max(0, Math.min(wanted, loaded.length - 1));
	const boots = loaded[index]?.items ?? [];
	const unit = (value: number, name: "hour" | "minute" | "second") =>
		formatNumber(value, { style: "unit", unit: name, unitDisplay: "narrow" });
	const duration = (minutes: number) => {
		const seconds = Math.round(minutes * 60);
		if (seconds < 60) return unit(seconds, "second");
		const hours = Math.floor(seconds / 3600);
		const rest = Math.floor((seconds % 3600) / 60);
		return hours === 0
			? unit(rest, "minute")
			: formatList([unit(hours, "hour"), unit(rest, "minute")], {
					type: "unit",
					style: "narrow",
				});
	};

	if (walking || !pages.data) {
		return (
			<QueryStatus
				isError={!walking && pages.isError}
				onRetry={() => pages.refetch()}
			/>
		);
	}
	return (
		<div className="space-y-3">
			<Table>
				<TableHeader>
					<TableRow className="hover:bg-transparent">
						<TableHead className="w-1/5">
							<Trans>Started</Trans>
						</TableHead>
						<TableHead className="w-1/5 text-right">
							<Trans>Run time</Trans>
						</TableHead>
						<TableHead className="w-1/5">
							<Trans>Size</Trans>
						</TableHead>
						<TableHead className="w-1/5">
							<Trans>Ended</Trans>
						</TableHead>
						<TableHead className="w-1/5 text-right">
							<Trans>Usage</Trans>
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{boots.length === 0 && (
						<TableRow className="hover:bg-transparent">
							<TableCell
								colSpan={6}
								className="py-6 text-center text-sm text-muted-foreground"
							>
								<Trans>No boots in this period.</Trans>
							</TableCell>
						</TableRow>
					)}
					{boots.map((boot) => {
						const end = bootEnd(boot);
						const pill = end && END_BADGES[end];
						const length = end === "running" ? "—" : duration(boot.minutes);
						return (
							<TableRow key={boot.id}>
								<TableCell className="tabular-nums">
									{formatDateTime(boot.startedAt, {
										month: "short",
										day: "numeric",
										hour: "2-digit",
										minute: "2-digit",
									})}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{length}
								</TableCell>
								<TableCell>
									{boot.size && i18n._(MACHINE_SIZE_NAMES[boot.size])}
								</TableCell>
								<TableCell>
									{pill ? (
										<ToneBadge tone={pill.tone}>{i18n._(pill.label)}</ToneBadge>
									) : (
										<span className="text-muted-foreground">
											<Trans context="boot end">Not recorded</Trans>
										</span>
									)}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{amount({ usd: boot.usageUsd, gbHours: boot.gbHours })}
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			{rowCount > 0 && (
				<Pager
					pageSizes={loaded.map((page) => page.items.length)}
					index={index}
					rowCount={rowCount}
					hasNextPage={hasNextPage}
					isFetchingNextPage={isFetchingNextPage}
					onPage={onPage}
					rows={rows}
					onRows={onRows}
				/>
			)}
		</div>
	);
}
