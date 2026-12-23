"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { MACHINE_SIZE_NAMES } from "@superset/shared/machine-size-names";
import type { ReactNode } from "react";
import { LuArrowDown } from "react-icons/lu";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../../../ui/table";
import { STATUS_BADGES } from "../../constants";
import { useUsageFormat } from "../../hooks/useUsageFormat";
import type {
	CloudUsageLink,
	CloudUsageRow,
	CloudUsageTarget,
	WorkspacesSort,
} from "../../types";
import type { Priced } from "../../utils/priced";
import { workspaceOf } from "../../utils/workspaceOf";
import { Person } from "../Person";

interface WorkspacesTableProps {
	Link: CloudUsageLink;
	rows: Priced<CloudUsageRow>[];
	isAdmin: boolean;
	period: string | undefined;
	/** Makes the headers sort links, on the Workspaces page. */
	sort?: { by: WorkspacesSort; to: (sort: WorkspacesSort) => CloudUsageTarget };
}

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
		<Table>
			<TableHeader>
				<TableRow className="hover:bg-transparent">
					<TableHead className="w-1/6">
						{head("name", <Trans>Workspace</Trans>)}
					</TableHead>
					{isAdmin && (
						<TableHead className="w-1/6">
							<Trans>Owner</Trans>
						</TableHead>
					)}
					<TableHead className="w-1/6">
						{head("status", <Trans>Status</Trans>)}
					</TableHead>
					<TableHead className="w-1/6">
						<Trans>Size</Trans>
					</TableHead>
					<TableHead className="w-1/6 text-right">
						{head("hours", <Trans>Billed hours</Trans>)}
					</TableHead>
					<TableHead className="w-1/6 text-right">
						{head("gbHours", <Trans>Usage</Trans>)}
					</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{rows.length === 0 && (
					<TableRow className="hover:bg-transparent">
						<TableCell
							colSpan={6}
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
					const size = workspace && i18n._(MACHINE_SIZE_NAMES[workspace.size]);
					return (
						<TableRow key={row.key ?? ""} className="relative">
							<TableCell>
								{workspace ? (
									<Link
										to={{
											view: "workspace",
											workspaceId: workspace.id,
											period,
										}}
										className="font-medium after:absolute after:inset-0"
									>
										{workspace.name}
									</Link>
								) : (
									<span className="text-muted-foreground">
										<Trans>Deleted workspace</Trans>
									</span>
								)}
							</TableCell>
							{isAdmin && (
								<TableCell>
									{owner && <Person name={owner} image={ownerImage} />}
								</TableCell>
							)}
							<TableCell>
								{workspace && (
									<span className="inline-flex gap-1.5 text-sm text-muted-foreground">
										{workspace.deleted ? (
											<Trans context="cloud workspace status">Deleted</Trans>
										) : (
											i18n._(STATUS_BADGES[workspace.status].label)
										)}
										{workspace.status === "asleep" &&
											workspace.lastBoot?.endReason === "usage_limit" && (
												<>
													<span aria-hidden>·</span>
													<Trans>Out of credits</Trans>
												</>
											)}
									</span>
								)}
							</TableCell>
							<TableCell>{size}</TableCell>
							<TableCell className="text-right tabular-nums">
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
	);
}
