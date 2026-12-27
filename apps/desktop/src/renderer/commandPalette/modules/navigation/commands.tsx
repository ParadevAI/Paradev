import { msg } from "@lingui/core/macro";
import { CANONICAL_URLS } from "@superset/shared/constants";
import {
	ArchiveIcon,
	BookOpenIcon,
	HistoryIcon,
	SettingsIcon,
} from "lucide-react";
import { TbStack2 } from "react-icons/tb";
import {
	BUILT_IN_VIEW_ARCHIVED,
	useWorkspacesFilterStore,
} from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { type SwitcherOpenedVia, useFrameStackStore } from "../../core/frames";
import type { Command, CommandProvider } from "../../core/types";
import { RecentlyViewedFrame } from "../../ui/RecentlyViewed/RecentlyViewedFrame";
import { settingsTabCommands } from "../settings/commands";

export const WORKSPACES_COMMAND_ID = "nav.workspaces";

export function openWorkspaceList(
	options: { via?: SwitcherOpenedVia; holdsModifier?: boolean } = {},
): void {
	useFrameStackStore.getState().openSwitcher({
		via: options.via ?? "command",
		holdsModifier: options.holdsModifier ?? false,
	});
}

export function toggleWorkspaceList(): void {
	const { open, root, setOpen } = useFrameStackStore.getState();
	if (open && root === "switcher") setOpen(false);
	else openWorkspaceList({ via: "pill" });
}

export const navigationProvider: CommandProvider = {
	id: "navigation",
	provide: () => {
		const commands: Command[] = [
			{
				id: "nav.settings",
				title: msg({ message: "Settings" }),
				section: "navigation",
				icon: SettingsIcon,
				hotkeyId: "OPEN_SETTINGS",
				children: settingsTabCommands,
				run: (ctx) => ctx.navigate("/settings/account"),
			},
			{
				id: "nav.recentlyViewed",
				title: msg({
					message: "Recently Viewed",
				}),
				section: "navigation",
				icon: HistoryIcon,
				keywords: ["history", "recent", "back"],
				renderFrame: () => <RecentlyViewedFrame />,
			},
			{
				id: WORKSPACES_COMMAND_ID,
				title: msg({
					message: "Workspaces",
				}),
				section: "navigation",
				icon: TbStack2,
				hotkeyId: "OPEN_WORKSPACE_LIST",
				keywords: ["workspace", "project", "repo", "repository", "switch"],
				run: () => openWorkspaceList({ via: "command" }),
			},
			{
				id: "nav.archivedWorkspaces",
				title: msg({ message: "Go to Archived" }),
				section: "navigation",
				icon: ArchiveIcon,
				keywords: [
					"archive",
					"archived",
					"restore",
					"unarchive",
					"deleted",
					"trash",
				],
				run: (ctx) => {
					useWorkspacesFilterStore.getState().applyView(BUILT_IN_VIEW_ARCHIVED);
					ctx.navigate("/workspaces");
				},
			},
			{
				id: "nav.docs",
				title: msg({
					message: "Open documentation",
				}),
				section: "navigation",
				icon: BookOpenIcon,
				keywords: ["docs", "help"],
				run: () => {
					window.open(CANONICAL_URLS.DOCS, "_blank", "noreferrer");
				},
			},
		];

		return commands;
	},
};
