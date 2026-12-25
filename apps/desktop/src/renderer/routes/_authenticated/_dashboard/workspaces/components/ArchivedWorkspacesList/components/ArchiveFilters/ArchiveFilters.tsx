import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { useMemo } from "react";
import { LuChevronDown, LuClock, LuMonitor, LuUser } from "react-icons/lu";
import { ToolbarMenuButton } from "renderer/routes/_authenticated/_dashboard/components/ToolbarMenuButton";
import { FilterChip } from "renderer/routes/_authenticated/_dashboard/workspaces/components/FilterChip";
import type { AccessibleV2Workspace } from "../../../../hooks/useAccessibleWorkspaces";
import {
	ALL_ARCHIVES,
	type ArchiveFilters as Filters,
} from "../../utils/filterArchives";

interface ArchiveFiltersProps {
	cloudEnabled: boolean;
	showClear?: boolean;
	workspaces: Pick<
		AccessibleV2Workspace,
		"createdByUserId" | "createdByName" | "isCreatedByCurrentUser"
	>[];
	value: Filters;
	onChange: (filters: Filters) => void;
}

export function ArchiveFilters({
	cloudEnabled,
	showClear = true,
	workspaces,
	value,
	onChange,
}: ArchiveFiltersProps) {
	const { t } = useLingui();
	const creators = useMemo(() => {
		const authors = new Map<string, string>();
		let current: string | null = null;
		for (const workspace of workspaces) {
			const id = workspace.createdByUserId ?? "unknown";
			if (authors.has(id)) continue;
			const name = workspace.createdByName;
			if (workspace.isCreatedByCurrentUser) current = id;
			authors.set(
				id,
				workspace.isCreatedByCurrentUser
					? t({ message: "You" })
					: (name ?? t({ message: "Unknown person" })),
			);
		}
		if (value.creator !== "all" && !authors.has(value.creator)) {
			authors.set(value.creator, t({ message: "Unknown person" }));
		}
		return [...authors].sort(([a, left], [b, right]) =>
			a === current ? -1 : b === current ? 1 : left.localeCompare(right),
		);
	}, [workspaces, value.creator, t]);
	const filters = [
		{
			key: "creator",
			label: t({ message: "Creator" }),
			Icon: LuUser,
			options: [["all", t({ message: "All authors" })], ...creators],
		},
		{
			key: "period",
			label: t({ message: "Date range" }),
			Icon: LuClock,
			options: [
				["all", t({ message: "All time" })],
				["hour", t({ message: "Last hour" })],
				["day", t({ message: "Last 24 hours" })],
				["week", t({ message: "Last 7 days" })],
				["month", t({ message: "Last 30 days" })],
				["older", t({ message: "Older than 30 days" })],
			],
		},
		{
			key: "host",
			label: t({ message: "Host" }),
			Icon: LuMonitor,
			options: [
				["all", t({ message: "All hosts" })],
				["local-device", t({ message: "This device" })],
				["cloud", t({ message: "Cloud" })],
				["remote-device", t({ message: "Other devices" })],
			],
		},
	] as const;
	return (
		<>
			{filters.map(({ key, label, Icon, options }) => {
				const active = value[key] !== "all";
				const selected = options.find(([id]) => id === value[key]);
				const menu = (
					<DropdownMenu modal={false}>
						<DropdownMenuTrigger asChild>
							<ToolbarMenuButton
								isActive={active}
								aria-label={label}
								aria-description={selected?.[1]}
								className={active ? "-mx-2 h-7" : undefined}
							>
								<Icon className="size-3.5" />
								<span className="max-w-40 truncate">
									{selected?.[1] ?? label}
								</span>
								<LuChevronDown className="size-3 opacity-60" />
							</ToolbarMenuButton>
						</DropdownMenuTrigger>
						<DropdownMenuContent
							align="start"
							className="max-h-[60vh] min-w-44 overflow-y-auto"
						>
							<DropdownMenuRadioGroup
								value={value[key]}
								onValueChange={(next) => onChange({ ...value, [key]: next })}
							>
								{options
									.filter(
										([id]) => key !== "host" || id !== "cloud" || cloudEnabled,
									)
									.map(([id, name]) => (
										<DropdownMenuRadioItem key={id} value={id}>
											<span className="max-w-64 truncate" title={name}>
												{name}
											</span>
										</DropdownMenuRadioItem>
									))}
							</DropdownMenuRadioGroup>
						</DropdownMenuContent>
					</DropdownMenu>
				);
				return (
					<FilterChip
						key={key}
						label={menu}
						description={selected?.[1]}
						onRemove={
							active ? () => onChange({ ...value, [key]: "all" }) : undefined
						}
					/>
				);
			})}
			{showClear &&
			filters.filter(({ key }) => value[key] !== "all").length > 1 ? (
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="h-7 px-2 text-xs text-muted-foreground"
					onClick={() => onChange(ALL_ARCHIVES)}
				>
					<Trans>Clear filters</Trans>
				</Button>
			) : null}
		</>
	);
}
