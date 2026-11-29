import { msg } from "@lingui/core/macro";
import {
	ArchiveIcon,
	FileIcon,
	LinkIcon,
	PlusIcon,
	SearchIcon,
	Trash2Icon,
	ZapIcon,
} from "lucide-react";
import { useDeleteWorkspaceIntent } from "renderer/stores/delete-workspace-intent";
import { useQuickCreateWorkspaceIntent } from "renderer/stores/quick-create-workspace-intent";
import { useRemoveFromSidebarIntent } from "renderer/stores/remove-workspace-from-sidebar-intent";
import { useFrameStackStore } from "../../core/frames";
import type { Command, CommandProvider } from "../../core/types";
import { LinkTaskFrame } from "../../ui/LinkTask/LinkTaskFrame";
import { QuickOpenFrame } from "../../ui/QuickOpen";
import { WorkspaceSearchFrame } from "../../ui/WorkspaceSearch";

const quickOpenCommand: Command = {
	id: "files.quickOpen",
	title: msg({
		message: "Search files",
	}),
	section: "workspace",
	icon: FileIcon,
	keywords: ["file picker", "quick open"],
	hotkeyId: "QUICK_OPEN",
	renderFrame: () => <QuickOpenFrame />,
	framePlaceholder: msg({ message: "Search files..." }),
};

const searchInWorkspaceCommand: Command = {
	id: "files.searchInWorkspace",
	title: msg({
		message: "Search in workspace",
	}),
	section: "workspace",
	icon: SearchIcon,
	keywords: ["grep", "find in files", "content search"],
	hotkeyId: "SEARCH_IN_WORKSPACE",
	renderFrame: () => <WorkspaceSearchFrame />,
	framePlaceholder: msg({ message: "Search in files..." }),
};

export function openQuickOpen(): void {
	const { setOpen, reset, pushFrame } = useFrameStackStore.getState();
	setOpen(true);
	reset();
	pushFrame(quickOpenCommand);
}

export function openSearchInWorkspace(): void {
	const { setOpen, reset, pushFrame } = useFrameStackStore.getState();
	setOpen(true);
	reset();
	pushFrame(searchInWorkspaceCommand);
}

export const workspaceProvider: CommandProvider = {
	id: "workspace",
	provide: (context) => {
		// Not gated on context.workspace — quick-create should work from any
		// dashboard view (e.g. the workspaces list), not just an open one.
		const quickCreate: Command = {
			id: "workspace.quickCreate",
			title: msg({
				message: "Quick create workspace",
			}),
			section: "workspace",
			icon: ZapIcon,
			hotkeyId: "QUICK_CREATE_WORKSPACE",
			keywords: ["new", "fast"],
			run: (ctx) =>
				useQuickCreateWorkspaceIntent
					.getState()
					.request(ctx.workspace?.projectId ?? null),
		};

		if (!context.workspace) return [quickCreate];
		const workspace = context.workspace;
		const commands: Command[] = [
			{
				id: "workspace.new",
				title: msg({
					message: "New workspace",
				}),
				section: "workspace",
				icon: PlusIcon,
				hotkeyId: "NEW_WORKSPACE",
				run: (ctx) => ctx.openNewWorkspace(workspace.projectId),
			},
			quickCreate,
			quickOpenCommand,
			searchInWorkspaceCommand,
			{
				id: "workspace.linkTask",
				title: msg({
					message: "Link task",
				}),
				section: "workspace",
				icon: LinkIcon,
				keywords: ["issue", "linear"],
				renderFrame: () => <LinkTaskFrame workspaceId={workspace.id} />,
			},
		];

		if (workspace.projectId) {
			commands.push({
				id: `workspace.removeFromSidebar:${workspace.id}`,
				title: msg({
					message: "Remove from sidebar",
				}),
				section: "workspace",
				icon: ArchiveIcon,
				keywords: ["hide"],
				run: () =>
					useRemoveFromSidebarIntent.getState().request({
						workspaceId: workspace.id,
						workspaceName: workspace.name,
						projectId: workspace.projectId ?? "",
					}),
			});
		}
		commands.push({
			id: `workspace.delete:${workspace.id}`,
			title: msg({
				message: "Delete workspace",
			}),
			section: "workspace",
			icon: Trash2Icon,
			keywords: ["archive", "remove", "close"],
			hotkeyId: "CLOSE_WORKSPACE",
			run: () =>
				useDeleteWorkspaceIntent.getState().request({
					workspaceId: workspace.id,
					workspaceName: workspace.name,
				}),
		});

		return commands;
	},
};
