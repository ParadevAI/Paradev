import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";

import {
	LuArchive,
	LuArchiveRestore,
	LuClock,
	LuEllipsis,
	LuLink,
	LuPlay,
	LuTrash2,
	LuUndo2,
} from "react-icons/lu";
import { AutomationGroupMenuItems } from "../../../components/AutomationGroupMenuItems";
import { AutomationBreadcrumbBar } from "../AutomationBreadcrumbBar";

export interface AutomationEditActions {
	dirty: boolean;
	saving: boolean;
	save: () => void;
	discard: () => void;
}

interface AutomationDetailHeaderProps {
	actions: AutomationEditActions;
	name: string;
	group: string | null;
	/** Every group in the organization, for "Move to group". */
	groups: string[];
	onMoveToGroup: (group: string | null) => void;
	onCopyLink: () => void;
	onArchive: () => void;
	onRestore: () => void;
	onDelete: () => void;
	onRunNow: () => void;
	onOpenHistory: () => void;
	archiveDisabled?: boolean;
	runNowDisabled?: boolean;
	/** Disables the actions — they're all owner-gated server-side. */
	readOnly?: boolean;
	archived?: boolean;
	/** Owner or organization owner; archiving is the one action that outlives read-only. */
	canArchive?: boolean;
}

export function AutomationDetailHeader({
	actions,
	name,
	group,
	groups,
	onMoveToGroup,
	onCopyLink,
	onArchive,
	onRestore,
	onDelete,
	onRunNow,
	onOpenHistory,
	archiveDisabled,
	runNowDisabled,
	readOnly,
	archived = false,
	canArchive = !readOnly,
}: AutomationDetailHeaderProps) {
	const { t } = useLingui();
	return (
		<AutomationBreadcrumbBar name={name} group={group}>
			{!readOnly && !archived && (
				<Button
					type="button"
					size="sm"
					disabled={!actions.dirty || actions.saving}
					onClick={actions.save}
				>
					{actions.saving ? <Trans>Saving...</Trans> : <Trans>Save</Trans>}
				</Button>
			)}
			<Tooltip>
				<TooltipTrigger asChild>
					<span className="inline-flex">
						<Button
							variant="outline"
							size="sm"
							className="h-8 gap-1.5 px-3"
							onClick={onRunNow}
							aria-label={t({ message: "Run now" })}
							disabled={readOnly || archived || runNowDisabled}
						>
							<LuPlay className="size-4" />
							<span>
								<Trans>Run</Trans>
							</span>
						</Button>
					</span>
				</TooltipTrigger>
				{archived ? (
					<TooltipContent>
						<Trans>Restore this automation to run it</Trans>
					</TooltipContent>
				) : (
					readOnly && (
						<TooltipContent>
							<Trans>Only the owner can run this automation</Trans>
						</TooltipContent>
					)
				)}
			</Tooltip>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t({
							message: "More actions",
						})}
					>
						<LuEllipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{!readOnly && !archived && actions.dirty && (
						<DropdownMenuItem
							disabled={actions.saving}
							onSelect={actions.discard}
						>
							<LuUndo2 className="size-4" />
							<Trans>Discard</Trans>
						</DropdownMenuItem>
					)}
					{!readOnly && !archived && (
						<DropdownMenuItem onSelect={onOpenHistory}>
							<LuClock className="size-4" />
							<Trans>Prompt history</Trans>
						</DropdownMenuItem>
					)}
					<DropdownMenuItem onSelect={onCopyLink}>
						<LuLink className="size-4" />
						<Trans>Copy link</Trans>
					</DropdownMenuItem>
					{!readOnly && !archived && (
						<AutomationGroupMenuItems
							kind="dropdown"
							groups={groups}
							currentGroup={group}
							onMove={onMoveToGroup}
						/>
					)}
					{archived ? (
						<DropdownMenuItem
							disabled={!canArchive || archiveDisabled}
							onSelect={onRestore}
						>
							<LuArchiveRestore className="size-4" />
							<Trans>Restore automation</Trans>
						</DropdownMenuItem>
					) : null}
					{archived ? (
						<DropdownMenuItem
							variant="destructive"
							disabled={!canArchive || archiveDisabled}
							onSelect={onDelete}
						>
							<LuTrash2 className="size-4" />
							<Trans>Delete permanently</Trans>
						</DropdownMenuItem>
					) : (
						<DropdownMenuItem
							disabled={!canArchive || archiveDisabled}
							onSelect={onArchive}
						>
							<LuArchive className="size-4" />
							<Trans>Archive automation</Trans>
						</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
		</AutomationBreadcrumbBar>
	);
}
