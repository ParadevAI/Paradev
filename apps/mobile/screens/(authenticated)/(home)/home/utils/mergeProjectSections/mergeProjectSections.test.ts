import { describe, expect, test } from "bun:test";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { HomeListItem } from "../../types";
import { mergeProjectSections } from "./mergeProjectSections";

const header = (
	machineId: string,
	projectId: string,
	extra: Partial<Extract<HomeListItem, { kind: "projectHeader" }>> = {},
): HomeListItem => ({
	kind: "projectHeader",
	machineId,
	projectId,
	name: projectId,
	count: 1,
	collapsed: false,
	attention: null,
	offline: false,
	...extra,
});

const row = (id: string, ts: number): HomeListItem => ({
	kind: "workspace",
	workspace: { id, name: id, ts } as unknown as HostWorkspaceItem,
});

const cloudRow = (id: string, ts: number): HomeListItem => ({
	kind: "cloudRow",
	row: { id, name: id, ts } as unknown as CloudWorkspaceRow,
});

const options = (collapsed: string[] = []) => ({
	sort: "active" as const,
	hostTime: (workspace: HostWorkspaceItem) =>
		(workspace as unknown as { ts: number }).ts,
	cloudTime: (r: CloudWorkspaceRow) => (r as unknown as { ts: number }).ts,
	hostAttention: () => null,
	cloudAttention: () => "review" as const,
	isCollapsed: (placeId: string, key: string) =>
		collapsed.includes(`${placeId}:${key}`),
});

const ids = (items: HomeListItem[]) =>
	items.flatMap((item) =>
		item.kind === "workspace"
			? [item.workspace.id]
			: item.kind === "cloudRow"
				? [item.row.id]
				: item.kind === "projectHeader"
					? [`# ${item.name}`]
					: [],
	);

describe("mergeProjectSections", () => {
	test("puts one project's rows from every host under one header, newest first", () => {
		const items = mergeProjectSections(
			[
				[header("m1", "p1"), row("a", 1), row("c", 3)],
				[header("m2", "p1"), row("b", 2)],
			],
			options(),
		);
		expect(ids(items)).toEqual(["# p1", "c", "b", "a"]);
		expect(items[0]).toMatchObject({
			count: 3,
			target: { machineId: "m1", projectId: "p1" },
		});
	});

	test("joins a Cloud repository to the host project with the same GitHub repo", () => {
		const items = mergeProjectSections(
			[
				[
					header("m1", "p1", { name: "paradev", repo: "org/paradev" }),
					row("a", 1),
				],
				[
					header("cloud", "r9", {
						name: "paradev-cloud",
						repo: "org/paradev",
						cloud: true,
					}),
					cloudRow("z", 2),
				],
			],
			options(),
		);
		expect(ids(items)).toEqual(["# paradev", "z", "a"]);
	});

	test("makes one group of a tag that host and Cloud workspaces both carry", () => {
		const folder = (
			machineId: string,
			name: string,
			parts: Extract<HomeListItem, { kind: "folderHeader" }>["parts"],
		): HomeListItem => ({
			kind: "folderHeader",
			machineId,
			folder: { key: `${machineId}:bugs`, tag: "bugs", name, color: null },
			count: 1,
			parts,
			collapsed: false,
			attention: null,
			offline: false,
		});
		const grouped = (item: HomeListItem): HomeListItem =>
			item.kind === "workspace" || item.kind === "cloudRow"
				? { ...item, group: { color: null, bar: null } }
				: item;
		const hostPart = {
			machineId: "m1",
			projectId: "p1",
			offline: false,
			workspaces: [],
		};
		const cloudPart = { settings: null, rows: [] };
		const places = [
			[
				header("m1", "p1", { repo: "org/paradev" }),
				folder("m1", "Bug bash", { hosts: [hostPart], cloud: null }),
				grouped(row("local", 1)),
			],
			[
				header("cloud", "repo-1", { repo: "org/paradev", cloud: true }),
				folder("cloud", "bugs", { hosts: [], cloud: cloudPart }),
				grouped(cloudRow("remote", 2)),
				cloudRow("loose", 3),
			],
		];

		const items = mergeProjectSections(places, options());
		const groups = items.filter((item) => item.kind === "folderHeader");
		expect(groups).toHaveLength(1);
		expect(groups[0]).toMatchObject({
			machineId: "all",
			folder: { name: "Bug bash", tag: "bugs" },
			count: 2,
			parts: { hosts: [hostPart], cloud: cloudPart },
		});
		expect(ids(items)).toEqual(["# p1", "loose", "remote", "local"]);

		const [group] = groups;
		if (group?.kind !== "folderHeader") throw new Error();
		const folded = mergeProjectSections(
			places,
			options([`all:${group.folder.key}`]),
		);
		expect(ids(folded)).toEqual(["# p1", "loose"]);
		expect(folded.find((item) => item.kind === "folderHeader")).toMatchObject({
			collapsed: true,
			attention: "review",
		});
	});

	test("lets new workspaces start only on an online host", () => {
		const [cloudOnly] = mergeProjectSections(
			[[header("cloud", "r1", { cloud: true }), cloudRow("z", 1)]],
			options(),
		);
		expect(cloudOnly).toMatchObject({ cloud: true, target: null });
		const [offlineFirst] = mergeProjectSections(
			[
				[header("m1", "p1", { offline: true }), row("a", 1)],
				[header("m2", "p1"), row("b", 1)],
			],
			options(),
		);
		expect(offlineFirst).toMatchObject({
			offline: false,
			target: { machineId: "m2", projectId: "p1" },
		});
	});

	test("folds a collapsed project and keeps its most urgent state", () => {
		const items = mergeProjectSections(
			[
				[header("m1", "p1", { repo: "org/x" }), row("a", 1)],
				[
					header("cloud", "r1", { repo: "org/x", cloud: true }),
					cloudRow("z", 2),
				],
			],
			options(["all:repo:org/x"]),
		);
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({ collapsed: true, attention: "review" });
	});

	test("keeps No project last", () => {
		const items = mergeProjectSections(
			[
				[header("m1", "__none"), row("a", 9)],
				[header("m2", "p1"), row("b", 1)],
			],
			options(),
		);
		expect(ids(items)).toEqual(["# p1", "b", "# __none", "a"]);
	});
});
