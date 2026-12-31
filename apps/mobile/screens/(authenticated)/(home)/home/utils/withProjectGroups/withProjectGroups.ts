import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";
import type { HomeListItem } from "../../types";
import { NO_PROJECT_SECTION_ID } from "../buildHostSection";
import { ALL_PLACES_ID, projectKeys } from "../mergeProjectSections";
import { strongestAttention } from "../strongestAttention";

type ProjectHeader = Extract<HomeListItem, { kind: "projectHeader" }>;

export interface ProjectGroupsOptions {
	groups: readonly { id: string; name: string; isCollapsed: boolean }[];
	/** A project's `projectGroupKey` to the id of its section. */
	groupByProject: Readonly<Record<string, string>>;
	ungroupedLabel: string;
	hostAttention: (workspace: HostWorkspaceItem) => TerminalAttention | null;
	cloudAttention: (row: CloudWorkspaceRow) => TerminalAttention | null;
}

/**
 * What a project is filed under: the same key in every scope, so a project
 * keeps its section between one machine, Cloud and all places. Null for
 * "No project", which has no section.
 */
export function projectGroupKey(header: ProjectHeader): string | null {
	if (header.projectId === NO_PROJECT_SECTION_ID) return null;
	if (header.machineId === ALL_PLACES_ID) return header.projectId;
	return projectKeys(header)[0] ?? null;
}

/**
 * Files projects under their sections, as desktop's sidebar does: each
 * section in order with its projects, then the projects in no section under
 * a label. A section with no projects in scope still shows, so it can be
 * renamed or removed. A list with no sections or no projects is unchanged.
 */
export function withProjectGroups(
	items: readonly HomeListItem[],
	{
		groups,
		groupByProject,
		ungroupedLabel,
		hostAttention,
		cloudAttention,
	}: ProjectGroupsOptions,
): HomeListItem[] {
	const start = items.findIndex((item) => item.kind === "projectHeader");
	if (groups.length === 0 || start === -1) return [...items];

	const byGroup = new Map<string, HomeListItem[]>(
		groups.map((group) => [group.id, []]),
	);
	const ungrouped: HomeListItem[] = [];
	let current = ungrouped;
	for (const item of items.slice(start)) {
		if (item.kind !== "projectHeader") {
			current.push(item);
			continue;
		}
		const key = projectGroupKey(item);
		const groupId = key ? groupByProject[key] : undefined;
		const bucket = groupId ? byGroup.get(groupId) : undefined;
		current = bucket ?? ungrouped;
		current.push({ ...item, groupId: bucket && groupId ? groupId : null });
	}

	const attentionOf = (item: HomeListItem) => {
		if (item.kind === "workspace") return hostAttention(item.workspace);
		if (item.kind === "cloudRow") return cloudAttention(item.row);
		if (item.kind === "projectHeader" || item.kind === "folderHeader") {
			return item.attention;
		}
		return null;
	};

	const sectioned = items.slice(0, start);
	for (const group of groups) {
		const body = byGroup.get(group.id) ?? [];
		sectioned.push({
			kind: "projectGroupHeader",
			groupId: group.id,
			name: group.name,
			collapsed: group.isCollapsed,
			count: body.reduce(
				(sum, item) => sum + (item.kind === "projectHeader" ? item.count : 0),
				0,
			),
			attention: group.isCollapsed
				? strongestAttention(body.map(attentionOf))
				: null,
		});
		if (group.isCollapsed) continue;
		if (body.length === 0) {
			sectioned.push({ kind: "projectGroupEmpty", groupId: group.id });
		} else {
			sectioned.push(...body);
		}
	}
	if (ungrouped.length > 0) {
		sectioned.push(
			{
				kind: "projectGroupHeader",
				groupId: null,
				name: ungroupedLabel,
				collapsed: false,
				count: 0,
				attention: null,
			},
			...ungrouped,
		);
	}
	return sectioned;
}
