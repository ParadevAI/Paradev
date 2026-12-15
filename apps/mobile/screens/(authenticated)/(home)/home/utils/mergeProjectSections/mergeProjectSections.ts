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

type FolderHeader = Extract<HomeListItem, { kind: "folderHeader" }>;

interface Row {
	item: HomeListItem;
	time: number;
	attention: TerminalAttention | null;
}

interface Child {
	/** Set for a group: its header as one place built it. */
	folder: FolderHeader | null;
	rows: Row[];
	time: number;
	name: string;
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

function sectionKeys(section: Section): string[] {
	const { header } = section;
	if (!header || header.projectId === NO_PROJECT_SECTION_ID) return ["none"];
	const place = header.cloud ? "cloud" : "project";
	const keys = [`${place}:${header.projectId}`];
	if (header.repo) keys.unshift(`repo:${header.repo}`);
	return keys;
}

function rowOf(item: HomeListItem, options: MergeOptions): Row | null {
	if (item.kind === "workspace") {
		return {
			item,
			time: rank(options.hostTime(item.workspace)),
			attention: options.hostAttention(item.workspace),
		};
	}
	if (item.kind === "cloudRow") {
		return {
			item,
			time: rank(options.cloudTime(item.row)),
			attention: options.cloudAttention(item.row),
		};
	}
	return null;
}

const rowName = ({ item }: Row) =>
	item.kind === "workspace"
		? item.workspace.name
		: item.kind === "cloudRow"
			? item.row.name
			: "";

const newestFirst = (a: Row, b: Row) =>
	b.time - a.time || rowName(a).localeCompare(rowName(b));

/**
 * A project's rows and groups from every place. A group is its tag: the
 * places' groups with one tag become one group, as on desktop.
 */
function childrenOf(sections: readonly Section[], options: MergeOptions) {
	const children: Child[] = [];
	const byTag = new Map<string, Child>();
	for (const { body } of sections) {
		let folder: Child | null = null;
		for (const item of body) {
			if (item.kind === "folderHeader") {
				folder = byTag.get(item.folder.tag) ?? null;
				if (!folder) {
					folder = { folder: item, rows: [], time: 0, name: item.folder.name };
					byTag.set(item.folder.tag, folder);
					children.push(folder);
				} else if (folder.folder) {
					folder.folder = joinFolders(folder.folder, item);
					folder.name = folder.folder.folder.name;
				}
				continue;
			}
			const row = rowOf(item, options);
			if (!row) continue;
			const inFolder =
				(item.kind === "workspace" || item.kind === "cloudRow") && !!item.group;
			if (inFolder && folder) {
				folder.rows.push(row);
				continue;
			}
			folder = null;
			children.push({
				folder: null,
				rows: [row],
				time: row.time,
				name: rowName(row),
			});
		}
	}
	for (const child of children) {
		if (!child.folder) continue;
		child.rows.sort(newestFirst);
		child.time =
			options.sort === "created"
				? Number.NEGATIVE_INFINITY
				: Math.max(
						Number.NEGATIVE_INFINITY,
						...child.rows.map((row) => row.time),
					);
	}
	return children;
}

/** A name or color a host saved wins over the bare tag another place shows. */
function joinFolders(first: FolderHeader, next: FolderHeader): FolderHeader {
	const named = (header: FolderHeader) =>
		header.folder.color !== null || header.folder.name !== header.folder.tag;
	return {
		...first,
		folder: !named(first) && named(next) ? next.folder : first.folder,
		count: first.count + next.count,
		offline: first.offline && next.offline,
		parts: {
			hosts: [...first.parts.hosts, ...next.parts.hosts],
			cloud: first.parts.cloud ?? next.parts.cloud,
		},
	};
}

/** The group's header and rows as the merged list shows them. */
function folderItems(
	group: Group,
	child: Child & { folder: FolderHeader },
	options: MergeOptions,
): HomeListItem[] {
	const { folder } = child.folder;
	const key = `${group.key}/${folder.tag}`;
	const collapsed = options.isCollapsed(ALL_PLACES_ID, key);
	const header: FolderHeader = {
		...child.folder,
		machineId: ALL_PLACES_ID,
		folder: { ...folder, key },
		collapsed,
		attention: collapsed
			? strongestAttention(child.rows.map((row) => row.attention))
			: null,
	};
	if (collapsed) return [header];
	return [
		header,
		...child.rows.map(({ item }) =>
			item.kind === "workspace" || item.kind === "cloudRow"
				? { ...item, group: { color: folder.color, bar: null } }
				: item,
		),
	];
}

function mergedHeader(
	group: Group,
	children: readonly Child[],
	options: MergeOptions,
): ProjectHeader {
	const headers = group.sections.flatMap((section) =>
		section.header ? [section.header] : [],
	);
	const named = headers.find((header) => !header.cloud) ?? headers[0];
	const creator = headers.find((header) => !header.offline && !header.cloud);
	const collapsed = options.isCollapsed(ALL_PLACES_ID, group.key);
	const isNone = group.key === "none";
	return {
		kind: "projectHeader",
		machineId: ALL_PLACES_ID,
		projectId: isNone ? NO_PROJECT_SECTION_ID : group.key,
		name: named?.name ?? "",
		iconUrl: named?.iconUrl ?? null,
		count: children.reduce((sum, child) => sum + child.rows.length, 0),
		collapsed,
		attention: collapsed
			? strongestAttention(
					children.flatMap((child) => child.rows.map((row) => row.attention)),
				)
			: null,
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
		const children = childrenOf(group.sections, options).sort(
			(a, b) => b.time - a.time || a.name.localeCompare(b.name),
		);
		const header = mergedHeader(group, children, options);
		items.push(header);
		if (header.collapsed) continue;
		for (const child of children) {
			const { folder } = child;
			if (folder)
				items.push(...folderItems(group, { ...child, folder }, options));
			else items.push(...child.rows.map((row) => row.item));
		}
	}
	return withGroupBars(items);
}
