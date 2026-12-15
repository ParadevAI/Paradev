import type { TagFolderSettingInput } from "@superset/shared/workspace-tag-folders";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";
import type { WorkspaceSort } from "../../stores/workspacesFilterStore/workspacesFilterStore";
import type { HomeListItem } from "../../types";
import { NO_PROJECT_SECTION_ID, withGroupBars } from "../buildHostSection";
import { groupByTagFolder } from "../groupByTagFolder";
import { orderProjectChildren } from "../orderProjectChildren";
import { strongestAttention } from "../strongestAttention";

export const CLOUD_PLACE_ID = "cloud";

export interface CloudRepo {
	id: string;
	fullName: string;
}

export type CloudRepos =
	| { status: "pending" }
	| { status: "error" }
	| { status: "success"; byWorkspace: ReadonlyMap<string, CloudRepo> };

/** The host project of a repository: where its groups' names and colors are kept. */
export interface CloudHostProject {
	machineId: string;
	projectId: string;
	tagSettings: readonly TagFolderSettingInput[];
	/** An offline host still names the groups, but takes no change. */
	online: boolean;
}

export interface CloudSectionOptions {
	sort: WorkspaceSort;
	/** Archived rows rank by when they were archived. */
	archived: boolean;
	rowAttention: (row: CloudWorkspaceRow) => TerminalAttention | null;
	isCollapsed: (placeId: string, key: string) => boolean;
	noProjectName: string;
	lifted?: ReadonlySet<string>;
	/** Ignores project collapse, for a list that merges places and folds them itself. */
	expandProjects?: boolean;
	/** By lowercased GitHub owner/name. */
	hostProject?: (repo: string) => CloudHostProject | null;
}

export function repoShortName(fullName: string): string {
	return fullName.slice(fullName.indexOf("/") + 1);
}

export function cloudRepoIconUrl(fullName: string): string | null {
	const separator = fullName.indexOf("/");
	if (separator <= 0) return null;
	const owner = encodeURIComponent(fullName.slice(0, separator));
	return `https://github.com/${owner}.png?size=64`;
}

export function cloudRepoName(
	repos: CloudRepos,
	workspaceId: string,
): string | null {
	if (repos.status !== "success") return null;
	const repo = repos.byWorkspace.get(workspaceId);
	return repo ? repoShortName(repo.fullName) : null;
}

/** The time a cloud row ranks by, as a host row does under the same sort. */
export function cloudRowSortTime(
	row: CloudWorkspaceRow,
	sort: WorkspaceSort,
	archived: boolean,
): number {
	if (archived) return (row.deletedAt ?? row.createdAt).getTime();
	if (sort !== "active") return row.createdAt.getTime();
	return (row.agentStatusAt ?? row.createdAt).getTime();
}

/**
 * Cloud's rows as a host lists its own: a section per primary repository,
 * groups from the rows' tags, then rows. Null while the repositories have
 * not answered, so rows are never filed under no repository by mistake; if
 * they failed, one flat list.
 */
export function buildCloudSection(
	rows: readonly CloudWorkspaceRow[],
	repos: CloudRepos,
	{
		sort,
		archived,
		rowAttention,
		isCollapsed,
		noProjectName,
		lifted,
		expandProjects = false,
		hostProject,
	}: CloudSectionOptions,
): HomeListItem[] | null {
	const time = (row: CloudWorkspaceRow) =>
		cloudRowSortTime(row, sort, archived);
	const newestFirst = (a: CloudWorkspaceRow, b: CloudWorkspaceRow) =>
		time(b) - time(a) || a.name.localeCompare(b.name);
	const sorted = rows.filter((row) => !lifted?.has(row.id)).sort(newestFirst);

	if (sorted.length === 0) return [];
	if (repos.status === "pending") return null;
	if (repos.status === "error") {
		return sorted.map((row) => ({ kind: "cloudRow", row }));
	}

	const sections = new Map<
		string,
		{
			name: string;
			iconUrl: string | null;
			repo: string | null;
			rows: CloudWorkspaceRow[];
		}
	>();
	for (const row of sorted) {
		const repo = repos.byWorkspace.get(row.id);
		const id = repo?.id ?? NO_PROJECT_SECTION_ID;
		const section = sections.get(id);
		if (section) section.rows.push(row);
		else {
			sections.set(id, {
				name: repo ? repoShortName(repo.fullName) : noProjectName,
				iconUrl: repo ? cloudRepoIconUrl(repo.fullName) : null,
				repo: repo ? repo.fullName.toLowerCase() : null,
				rows: [row],
			});
		}
	}

	const ordered = [...sections.entries()].sort(([aId, a], [bId, b]) => {
		if (aId === NO_PROJECT_SECTION_ID) return 1;
		if (bId === NO_PROJECT_SECTION_ID) return -1;
		return a.name.localeCompare(b.name);
	});

	const items: HomeListItem[] = [];
	for (const [id, section] of ordered) {
		const collapsed = !expandProjects && isCollapsed(CLOUD_PLACE_ID, id);
		items.push({
			kind: "projectHeader",
			machineId: CLOUD_PLACE_ID,
			projectId: id,
			name: section.name,
			iconUrl: section.iconUrl,
			repo: section.repo,
			count: section.rows.length,
			collapsed,
			attention: collapsed
				? strongestAttention(section.rows.map(rowAttention))
				: null,
			offline: false,
			cloud: true,
		});
		if (collapsed) continue;
		const host = section.repo ? (hostProject?.(section.repo) ?? null) : null;
		const grouped = groupByTagFolder(
			host?.projectId ?? (id === NO_PROJECT_SECTION_ID ? null : id),
			section.rows,
			host?.tagSettings ?? [],
		);
		const parts = {
			hosts: [],
			cloud: {
				settings: host?.online
					? { machineId: host.machineId, projectId: host.projectId }
					: null,
				rows: section.rows,
			},
		};
		for (const child of orderProjectChildren(grouped, sort, time)) {
			if (child.type === "workspace") {
				items.push({ kind: "cloudRow", row: child.workspace });
				continue;
			}
			const { folder } = child;
			const folderCollapsed =
				!expandProjects && isCollapsed(CLOUD_PLACE_ID, folder.key);
			items.push({
				kind: "folderHeader",
				machineId: CLOUD_PLACE_ID,
				folder: {
					key: folder.key,
					tag: folder.tag,
					name: folder.name,
					color: folder.color,
				},
				count: folder.workspaces.length,
				parts,
				collapsed: folderCollapsed,
				attention: folderCollapsed
					? strongestAttention(folder.workspaces.map(rowAttention))
					: null,
				offline: false,
			});
			if (folderCollapsed) continue;
			for (const row of folder.workspaces) {
				items.push({
					kind: "cloudRow",
					row,
					group: { color: folder.color, bar: null },
				});
			}
		}
	}
	return withGroupBars(items);
}
