import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { TerminalAttention } from "../../hooks/useHostTerminals/attention";
import type { WorkspaceSort } from "../../stores/workspacesFilterStore/workspacesFilterStore";
import type { HomeListItem } from "../../types";
import { NO_PROJECT_SECTION_ID, withGroupBars } from "../buildHostSection";
import { strongestAttention } from "../strongestAttention";

/** The collapse place of a project header that merges every place. */
export const ALL_PLACES_ID = "all";

type ProjectHeader = Extract<HomeListItem, { kind: "projectHeader" }>;

interface Section {
	header: ProjectHeader | null;
	body: HomeListItem[];
}

interface Child {
	items: HomeListItem[];
	time: number;
	name: string;
	attentions: (TerminalAttention | null)[];
}

interface Group {
	key: string;
	sections: Section[];
}

export interface MergeOptions {
	sort: WorkspaceSort;
	hostTime: (workspace: HostWorkspaceItem) => number;
	cloudTime: (row: CloudWorkspaceRow) => number;
	hostAttention: (workspace: HostWorkspaceItem) => TerminalAttention | null;
	cloudAttention: (row: CloudWorkspaceRow) => TerminalAttention | null;
	isCollapsed: (placeId: string, key: string) => boolean;
}

// A missing time sorts below every known one, so the order stays total.
const rank = (time: number) =>
	Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;

function splitSections(items: readonly HomeListItem[]): Section[] {
	const sections: Section[] = [];
	let current: Section | null = null;
	for (const item of items) {
		if (item.kind === "projectHeader") {
			current = { header: item, body: [] };
			sections.push(current);
			continue;
		}
		if (!current) {
			current = { header: null, body: [] };
			sections.push(current);
		}
		current.body.push(item);
	}
	return sections;
}

/** The keys one place's project merges under, the GitHub repository first. */
export function projectKeys(header: ProjectHeader): string[] {
	const place = header.cloud ? "cloud" : "project";
	const keys = [`${place}:${header.projectId}`];
	if (header.repo) keys.unshift(`repo:${header.repo}`);
	return keys;
}

function sectionKeys(section: Section): string[] {
	const { header } = section;
	if (!header || header.projectId === NO_PROJECT_SECTION_ID) return ["none"];
	return projectKeys(header);
}

function childrenOf(body: readonly HomeListItem[], options: MergeOptions) {
	const children: Child[] = [];
	let folder: Child | null = null;
	for (const item of body) {
		if (item.kind === "folderHeader") {
			const times = item.groups
				? item.folder.workspaces.map(options.hostTime)
				: item.folder.workspaces.map(options.cloudTime);
			folder = {
				items: [item],
				time:
					options.sort === "created"
						? Number.NEGATIVE_INFINITY
						: Math.max(Number.NEGATIVE_INFINITY, ...times.map(rank)),
				name: item.folder.name,
				attentions: item.groups
					? item.folder.workspaces.map(options.hostAttention)
					: item.folder.workspaces.map(options.cloudAttention),
			};
			children.push(folder);
			continue;
		}
		const inFolder =
			(item.kind === "workspace" && !!item.group) ||
			(item.kind === "cloudRow" && !!item.grouped);
		if (inFolder && folder) {
			folder.items.push(item);
			continue;
		}
		folder = null;
		if (item.kind === "workspace") {
			children.push({
				items: [item],
				time: rank(options.hostTime(item.workspace)),
				name: item.workspace.name,
				attentions: [options.hostAttention(item.workspace)],
			});
		} else if (item.kind === "cloudRow") {
			children.push({
				items: [item],
				time: rank(options.cloudTime(item.row)),
				name: item.row.name,
				attentions: [options.cloudAttention(item.row)],
			});
		}
	}
	return children;
}

function mergedHeader(
	group: Group,
	summary: Pick<ProjectHeader, "count" | "collapsed" | "attention">,
): ProjectHeader {
	const headers = group.sections.flatMap((section) =>
		section.header ? [section.header] : [],
	);
	const named = headers.find((header) => !header.cloud) ?? headers[0];
	const creator = headers.find((header) => !header.offline && !header.cloud);
	const isNone = group.key === "none";
	return {
		kind: "projectHeader",
		machineId: ALL_PLACES_ID,
		projectId: isNone ? NO_PROJECT_SECTION_ID : group.key,
		name: named?.name ?? "",
		iconUrl: named?.iconUrl ?? null,
		...summary,
		offline: headers.length > 0 && headers.every((header) => header.offline),
		cloud: !creator,
		target: creator
			? {
					machineId: creator.machineId,
					projectId: isNone ? null : creator.projectId,
				}
			: null,
	};
}

/**
 * Several places' project sections as one list: a section per project, its
 * rows from every place ordered together. Sections are the same project when
 * they share an id or a GitHub repository.
 */
export function mergeProjectSections(
	places: readonly (readonly HomeListItem[])[],
	options: MergeOptions,
): HomeListItem[] {
	const groups: Group[] = [];
	const byKey = new Map<string, Group>();
	for (const section of places.flatMap(splitSections)) {
		const keys = sectionKeys(section);
		let group = keys.map((key) => byKey.get(key)).find(Boolean);
		if (!group) {
			group = { key: keys[0] ?? "none", sections: [] };
			groups.push(group);
		}
		group.sections.push(section);
		for (const key of keys) byKey.set(key, group);
	}
	groups.sort((a, b) => Number(a.key === "none") - Number(b.key === "none"));

	const items: HomeListItem[] = [];
	for (const group of groups) {
		const collapsed = options.isCollapsed(ALL_PLACES_ID, group.key);
		const only = group.sections.length === 1 ? group.sections[0] : null;
		if (only?.header && !collapsed) {
			items.push(
				mergedHeader(group, {
					count: only.header.count,
					collapsed,
					attention: null,
				}),
			);
			for (const item of only.body) items.push(item);
			continue;
		}

		const children = group.sections.flatMap((section) =>
			childrenOf(section.body, options),
		);
		items.push(
			mergedHeader(group, {
				count: children.reduce(
					(sum, child) => sum + child.attentions.length,
					0,
				),
				collapsed,
				attention: collapsed
					? strongestAttention(children.flatMap((child) => child.attentions))
					: null,
			}),
		);
		if (collapsed) continue;
		children.sort((a, b) => b.time - a.time || a.name.localeCompare(b.name));
		for (const child of children) items.push(...child.items);
	}
	return withGroupBars(items);
}
