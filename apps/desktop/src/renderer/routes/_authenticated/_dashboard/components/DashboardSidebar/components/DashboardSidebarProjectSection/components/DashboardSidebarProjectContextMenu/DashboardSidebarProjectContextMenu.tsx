import { Trans } from "@lingui/react/macro";
import {
	ContextMenu,
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import {
	LuEye,
	LuEyeOff,
	LuFolderInput,
	LuFolderOpen,
	LuFolderPlus,
	LuList,
	LuPencil,
	LuPlus,
	LuSettings,
	LuTrash2,
	LuX,
} from "react-icons/lu";
import { useUserPreferences } from "renderer/hooks/useUserPreferences";
import { useDashboardSidebarProjectGroups } from "../../../../providers/DashboardSidebarProjectGroupsProvider";
import type { DashboardSidebarProject } from "../../../../types";

interface DashboardSidebarProjectContextMenuProps {
	projectId: string;
	/** A `cloud-repo` stand-in has no checkout, settings or name of its own. */
	kind?: DashboardSidebarProject["kind"];
	groupId: string | null;
	onCreateSection: () => void;
	onImportWorktrees: () => void;
	onOpenInFinder: () => void;
	onOpenSettings: () => void;
	onHide: () => void;
	/** Null when the user cannot delete (not an organization owner). */
	onDelete: (() => void) | null;
	onRename: () => void;
	children: React.ReactNode;
}

export function DashboardSidebarProjectContextMenu({
	projectId,
	kind,
	groupId,
	onCreateSection,
	onImportWorktrees,
	onOpenInFinder,
	onOpenSettings,
	onHide,
	onDelete,
	onRename,
	children,
}: DashboardSidebarProjectContextMenuProps) {
	const { preferences, setTagFolderHidden } = useUserPreferences();
	const hiddenTags = preferences.hiddenTagFolders[projectId] ?? [];
	const hasCheckout = kind !== "cloud-repo";
	const { groups, canCreateGroup, requestCreateGroup, setProjectGroup } =
		useDashboardSidebarProjectGroups();
	const currentGroup = groups.find((group) => group.id === groupId) ?? null;
	const currentGroupName = currentGroup?.name;
	return (
		<ContextMenu>
			<ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
			<ContextMenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
				{hasCheckout && (
					<>
						<ContextMenuItem onSelect={onRename}>
							<LuPencil className="size-4 mr-2" />
							<Trans>Rename</Trans>
						</ContextMenuItem>
						<ContextMenuSeparator />
						<ContextMenuItem onSelect={onOpenInFinder}>
							<LuFolderOpen className="size-4 mr-2" />
							<Trans>Open in Finder</Trans>
						</ContextMenuItem>
						<ContextMenuItem onSelect={onOpenSettings}>
							<LuSettings className="size-4 mr-2" />
							<Trans>Project Settings</Trans>
						</ContextMenuItem>
						<ContextMenuItem onSelect={onCreateSection}>
							<LuFolderPlus className="size-4 mr-2" />
							<Trans>New group</Trans>
						</ContextMenuItem>
						{hiddenTags.length > 0 ? (
							<ContextMenuSub>
								<ContextMenuSubTrigger>
									<LuEye className="size-4 mr-2" />
									<Trans>Hidden folders</Trans>
								</ContextMenuSubTrigger>
								<ContextMenuSubContent className="w-48 max-h-80 overflow-y-auto">
									{hiddenTags.map((tag) => (
										<ContextMenuItem
											key={tag}
											onSelect={() => setTagFolderHidden(projectId, tag, false)}
										>
											{tag}
										</ContextMenuItem>
									))}
								</ContextMenuSubContent>
							</ContextMenuSub>
						) : null}
						<ContextMenuItem onSelect={onImportWorktrees}>
							<LuFolderInput className="size-4 mr-2" />
							<Trans>Import untracked worktrees</Trans>
						</ContextMenuItem>
						<ContextMenuSeparator />
					</>
				)}
				<ContextMenuSub>
					<ContextMenuSubTrigger>
						<LuList className="size-4 mr-2" />
						<Trans>Section</Trans>
					</ContextMenuSubTrigger>
					<ContextMenuSubContent className="w-48 max-h-80 overflow-y-auto">
						{groups.map((group) => (
							<ContextMenuCheckboxItem
								key={group.id}
								checked={group.id === currentGroup?.id}
								onSelect={() => setProjectGroup(projectId, group.id)}
							>
								{group.name}
							</ContextMenuCheckboxItem>
						))}
						{currentGroup ? (
							<ContextMenuItem
								onSelect={() => setProjectGroup(projectId, null)}
							>
								<LuX className="size-4" />
								<Trans>Remove from {currentGroupName}</Trans>
							</ContextMenuItem>
						) : null}
						{groups.length > 0 ? <ContextMenuSeparator /> : null}
						<ContextMenuItem
							disabled={!canCreateGroup}
							onSelect={() => requestCreateGroup(projectId)}
						>
							<LuPlus className="size-4" />
							<Trans>New section…</Trans>
						</ContextMenuItem>
					</ContextMenuSubContent>
				</ContextMenuSub>
				<ContextMenuSeparator />
				<ContextMenuItem onSelect={onHide}>
					<LuEyeOff className="size-4 mr-2" />
					<Trans>Hide from Sidebar</Trans>
				</ContextMenuItem>
				{onDelete ? (
					<ContextMenuItem variant="destructive" onSelect={onDelete}>
						<LuTrash2 className="size-4 mr-2" />
						<Trans>Delete Project…</Trans>
					</ContextMenuItem>
				) : null}
			</ContextMenuContent>
		</ContextMenu>
	);
}
