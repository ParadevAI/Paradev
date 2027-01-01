import { describe, expect, test } from "bun:test";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import type { HomeListItem } from "../../types";
import {
	buildHomeList,
	type HomeListHost,
	type HomeListInput,
} from "./buildHomeList";

const workspace = (id: string, hostId: string): HostWorkspaceItem =>
	({
		id,
		hostId,
		projectId: null,
		name: id,
		branch: id,
		tags: [],
		hostReachable: true,
	}) as unknown as HostWorkspaceItem;

const host = (
	machineId: string,
	ids: string[],
	online = true,
): HomeListHost => ({
	machineId,
	name: machineId,
	isOnline: online,
	status: online ? "online" : "offline",
	state: {
		workspaces: ids.map((id) => workspace(id, machineId)),
		isReady: true,
		failed: false,
	},
	projects: [],
	tagSettings: [],
});

const input = (overrides: Partial<HomeListInput>): HomeListInput => ({
	scope: "multi",
	hosts: [],
	cloudRows: [],
	cloudRepos: { status: "pending" },
	cloudInPlaces: false,
	archived: false,
	sort: "active",
	pinnedAt: {},
	collapsed: {},
	projectGroups: { groups: [], groupByProject: {} },
	activityTs: () => 0,
	hostAttention: () => "review",
	cloudAttention: () => null,
	labels: { noProject: "No project", pinned: "Pinned", projects: "Projects" },
	...overrides,
});

const workspaceIds = (items: HomeListItem[]) =>
	items.flatMap((item) =>
		item.kind === "workspace" ? [item.workspace.id] : [],
	);

describe("buildHomeList", () => {
	test("lists a pinned row once, at the top, and leaves it out of its project", () => {
		const list = buildHomeList(
			input({ hosts: [host("m1", ["a", "b"])], pinnedAt: { b: 1 } }),
		);
		expect(list.items[0]).toMatchObject({ kind: "placeLabel", name: "Pinned" });
		expect(workspaceIds(list.items)).toEqual(["b", "a"]);
	});

	test("lists every host's workspaces with no host headers", () => {
		const list = buildHomeList(
			input({ hosts: [host("m1", ["a"]), host("m2", ["b"])] }),
		);
		expect(list.items.some((item) => item.kind === "placeLabel")).toBe(false);
		expect(
			list.items.filter((item) => item.kind === "projectHeader"),
		).toHaveLength(1);
		expect(workspaceIds(list.items).sort()).toEqual(["a", "b"]);
	});

	test("says the list is empty once every host has answered", () => {
		const list = buildHomeList(input({ hosts: [host("m1", [])] }));
		expect(list).toMatchObject({ items: [], allPlacesLoading: false });
	});

	test("shows the placeholder for one offline host with nothing cached", () => {
		const offline = { ...host("m1", [], false), state: undefined };
		const list = buildHomeList(input({ scope: "host", hosts: [offline] }));
		expect(list.showOfflinePlaceholder).toBe(true);
		expect(list.items).toEqual([
			{ kind: "hostOffline", hostName: "m1", lastSeenAt: undefined },
		]);
	});
});

test("several empty hosts load only while presence is pending", () => {
	const machine = host("m1", [], false);
	machine.status = "pending";
	const build = () =>
		buildHomeList(input({ hosts: [machine] })).allPlacesLoading;
	expect(build()).toBe(true);
	machine.status = "unknown";
	expect(build()).toBe(false);
});

test("one host's failed list does not keep several hosts loading", () => {
	const machine = host("m1", []);
	if (!machine.state) throw new Error("Expected host state");
	machine.state.failed = true;
	const list = buildHomeList(input({ hosts: [machine, host("m2", [])] }));
	expect(list).toMatchObject({ items: [], allPlacesLoading: false });
});
