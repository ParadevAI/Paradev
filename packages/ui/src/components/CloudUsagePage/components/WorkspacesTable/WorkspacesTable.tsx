"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import type { ReactNode } from "react";
import { LuArrowDown } from "react-icons/lu";
import { cn } from "../../../../lib/utils";
import { Badge } from "../../../ui/badge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../../../ui/table";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type {
	CloudUsageLink,
	CloudUsageTarget,
	WorkspacesSort,
} from "../../types";
import type { PricedRow } from "../../utils/priced";
import { workspaceOf } from "../../utils/workspaceOf";
import { Person } from "../Person";
import { StatusBadge } from "../StatusBadge";

interface WorkspacesTableProps {
	Link: CloudUsageLink;
	rows: PricedRow[];
	isAdmin: boolean;
	period: string | undefined;
	/** Makes the headers sort links, on the Workspaces page. */
	sort?: { by: WorkspacesSort; to: (sort: WorkspacesSort) => CloudUsageTarget };
}

/** Folding, by the table's own width: owner and hours go first, then size. */
const WIDE = "hidden @3xl:table-cell";
const MEDIUM = "hidden @xl:table-cell";

export function WorkspacesTable({
	Link,
	rows,
	isAdmin,
	period,
	sort,
}: WorkspacesTableProps) {
	const { i18n } = useLingui();
	const { formatNumber } = useFormat();
	const { dollars } = useUsageFormat();
	const head = (by: WorkspacesSort, label: ReactNode) =>
		sort ? (
			<Link to={sort.to(by)} className="hover:text-foreground">
				{label}
				{sort.by === by && (
					<LuArrowDown aria-hidden className="ml-1 inline size-3.5" />
				)}
			</Link>
		) : (
			label
		);

	return (
		<div className="@container">
			<Table>
				<TableHeader>
					<TableRow className="hover:bg-transparent">
						<TableHead className="@2xl:w-1/6 whitespace-normal">
							{head("name", <Trans>Workspace</Trans>)}
						</TableHead>
						{isAdmin && (
							<TableHead className={cn(WIDE, "@2xl:w-1/6")}>
								<Trans>Owner</Trans>
							</TableHead>
						)}
						<TableHead className="@2xl:w-1/6">
							{head("status", <Trans>Status</Trans>)}
						</TableHead>
						<TableHead className={cn(MEDIUM, "@2xl:w-1/6")}>
							<Trans>Size</Trans>
						</TableHead>
						<TableHead className={cn(WIDE, "@2xl:w-1/6 text-right")}>
							{head("hours", <Trans>Billed hours</Trans>)}
						</TableHead>
						<TableHead className="w-20 whitespace-normal text-right @xl:w-28 @2xl:w-1/6">
							{head("gbHours", <Trans>Usage</Trans>)}
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.length === 0 && (
						<TableRow className="hover:bg-transparent">
							<TableCell
								colSpan={7}
								className="py-6 text-center text-sm text-muted-foreground"
							>
								<Trans>No workspaces.</Trans>
							</TableCell>
						</TableRow>
					)}
					{rows.map((row) => {
						const workspace = workspaceOf(row);
						const owner = workspace?.owner?.name;
						const ownerImage = workspace?.owner?.image ?? null;
						const size =
							workspace && i18n._(MACHINE_SIZE_NAMES[workspace.size]);
						return (
							<TableRow key={row.key ?? ""} className="relative">
								<TableCell className="whitespace-normal @2xl:whitespace-nowrap">
									{workspace ? (
										<Link
											to={{
												view: "workspace",
												workspaceId: workspace.id,
												period,
											}}
											className="font-medium break-words after:absolute after:inset-0"
										>
											{workspace.name}
										</Link>
									) : (
										<span className="text-muted-foreground">
											<Trans>Deleted workspace</Trans>
										</span>
									)}
									<div className="flex min-w-0 flex-wrap gap-x-3 text-xs text-muted-foreground @3xl:hidden">
										{isAdmin && owner && (
											<span className="break-words">{owner}</span>
										)}
										{size && (
											<span className="whitespace-nowrap @xl:hidden">
												{size}
											</span>
										)}
									</div>
								</TableCell>
								{isAdmin && (
									<TableCell className={cn(WIDE, "whitespace-normal")}>
										{owner && <Person name={owner} image={ownerImage} />}
									</TableCell>
								)}
								<TableCell className="whitespace-normal">
									{workspace && (
										<span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
											<StatusBadge workspace={workspace} />
											{workspace.status === "asleep" &&
												workspace.lastBoot?.endReason === "usage_limit" && (
													<Badge variant="warning">
														<Trans>Out of credits</Trans>
													</Badge>
												)}
										</span>
									)}
								</TableCell>
								<TableCell className={MEDIUM}>{size}</TableCell>
								<TableCell className={cn(WIDE, "text-right tabular-nums")}>
									{formatNumber(row.hours, { maximumFractionDigits: 0 })}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{dollars(row.usageUsd)}
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
		</div>
	);
}
