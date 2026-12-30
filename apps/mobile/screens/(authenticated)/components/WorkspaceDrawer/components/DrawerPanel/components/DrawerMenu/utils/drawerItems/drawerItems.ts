import type { DrawerWorkspace } from "../../DrawerMenu.types";

export type DrawerItem =
	| { kind: "label"; key: string; label: string }
	| { kind: "divider"; key: string }
	| { kind: "workspace"; key: string; workspace: DrawerWorkspace };

const row = (workspace: DrawerWorkspace): DrawerItem => ({
	kind: "workspace",
	key: workspace.id,
	workspace,
});

/** The list rows: pinned workspaces under their label, a divider, then the rest. */
export function drawerItems(
	workspaces: readonly DrawerWorkspace[],
	pinnedLabel: string,
): DrawerItem[] {
	const pinned = workspaces.filter((workspace) => workspace.pinned);
	const rest = workspaces.filter((workspace) => !workspace.pinned);
	if (pinned.length === 0) return rest.map(row);
	return [
		{ kind: "label", key: "pinned-label", label: pinnedLabel },
		...pinned.map(row),
		...(rest.length > 0
			? [{ kind: "divider", key: "pinned-divider" } as const]
			: []),
		...rest.map(row),
	];
}
