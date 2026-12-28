import { Trans, useLingui } from "@lingui/react/macro";
import { alert } from "@superset/ui/atoms/Alert";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";

import { useBlocker } from "@tanstack/react-router";
import { useRef } from "react";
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
import { GATED_FEATURES, usePaywall } from "renderer/components/Paywall";
import { AutomationGroupMenuItems } from "../../../components/AutomationGroupMenuItems";
import { AutomationBreadcrumbBar } from "../AutomationBreadcrumbBar";

export interface AutomationEditActions {
	dirty: boolean;
	saving: boolean;
	save: () => Promise<boolean>;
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
	const confirming = useRef(false);
	const { gateFeature } = usePaywall();

	const confirmEdits = async (intent: "leave" | "run") => {
		if (actions.saving || confirming.current) return false;
		confirming.current = true;
		try {
			return await new Promise<boolean>((resolve) => {
				const cancel = () => resolve(false);
				const shown = alert({
					title: t({ message: "Unsaved changes" }),
					description:
						intent === "run"
							? t({
									message: "Save your changes before running this automation?",
								})
							: t({
									message: "Your changes will be lost if you don't save them.",
								}),
					onDismiss: cancel,
					actions: [
						{
							label:
								intent === "run"
									? t({ message: "Save and run" })
									: t({ message: "Save" }),
							onClick: async () => resolve(await actions.save()),
						},
						...(intent === "leave"
							? [
									{
										label: t({ message: "Discard" }),
										variant: "destructive" as const,
										onClick: () => resolve(true),
									},
								]
							: []),
						{
							label: t({ message: "Cancel" }),
							variant: "outline",
							onClick: cancel,
						},
					],
				});
				if (!shown) cancel();
			});
		} finally {
			confirming.current = false;
		}
	};

	useBlocker({
		disabled: !actions.dirty,
		shouldBlockFn: async ({ current, next }) =>
			current.pathname !== next.pathname && !(await confirmEdits("leave")),
	});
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
							onClick={() =>
								gateFeature(GATED_FEATURES.AUTOMATIONS, async () => {
									if (!actions.dirty || (await confirmEdits("run"))) onRunNow();
								})
							}
							aria-label={t({ message: "Run now" })}
							disabled={
								readOnly || archived || runNowDisabled || actions.saving
							}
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
							disabled={!canArchive || archiveDisabled || actions.dirty}
							onSelect={onArchive}
						>
							<LuArchive className="size-4" />
							<Trans>Archive automation</Trans>
							{actions.dirty && (
								<span className="ml-auto text-xs">
									<Trans>Unsaved changes</Trans>
								</span>
							)}
						</DropdownMenuItem>
					)}
				</DropdownMenuContent>
			</DropdownMenu>
		</AutomationBreadcrumbBar>
	);
}
