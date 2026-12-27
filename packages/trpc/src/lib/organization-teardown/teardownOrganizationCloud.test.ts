import { beforeEach, describe, expect, test } from "bun:test";
import {
	environmentBoxes,
	type TeardownDeps,
	teardownOrganizationCloud,
} from "./teardownOrganizationCloud";

const ORG = "org-1";

let log: string[];
let workspaceRows: Map<string, { provider: string; box: string }>;
let environmentRows: Map<string, string[]>;
let devRows: Map<string, string[]>;
let failDev: string | null;
let fileRows: string[];
let clock: number;
let failSettle: Error | null;
let failBox: string | null;
let production: boolean;
let onFileBatch: () => void;
let onBoxDelete: (name: string) => void;

const deps: TeardownDeps = {
	settle: async () => {
		log.push("settle");
		if (failSettle) throw failSettle;
	},
	workspaces: async () =>
		[...workspaceRows].map(([id, row]) => ({
			id,
			provider: row.provider,
			providerSandboxId: row.box,
		})),
	archiveWorkspace: async (id) => {
		log.push(`archive ${id}`);
	},
	deleteWorkspaceRow: async (id) => {
		log.push(`row.delete ${id}`);
		workspaceRows.delete(id);
	},
	environments: async () =>
		[...environmentRows].map(([id, boxes]) => ({ id, boxes })),
	deleteEnvironmentRow: async (id) => {
		log.push(`environment.delete ${id}`);
		environmentRows.delete(id);
	},
	devs: async () => [...devRows].map(([id, sessions]) => ({ id, sessions })),
	destroyDev: async ({ id, sessions }) => {
		if (id === failDev) throw new Error(`destroy ${id} failed`);
		log.push(`dev.destroy ${id} ${sessions.join(",")}`);
	},
	deleteDevRow: async (id) => {
		log.push(`dev.delete ${id}`);
		devRows.delete(id);
	},
	fileBatch: async (_organizationId, limit) => {
		onFileBatch();
		return fileRows.slice(0, limit);
	},
	deleteFileRows: async (ids) => {
		log.push(`files.delete ${ids.length}`);
		fileRows = fileRows.filter((id) => !ids.includes(id));
	},
	deleteSandbox: async (name) => {
		if (name === failBox) throw new Error(`delete ${name} failed`);
		log.push(`box.delete ${name}`);
		onBoxDelete(name);
	},
	deleteObjects: async (keys) => {
		log.push(`objects.delete ${keys.length}`);
	},
	providerCallsAllowed: () => production,
	now: () => clock,
};

const teardown = (deadline?: number) =>
	teardownOrganizationCloud(ORG, { deadline, deps });

describe("teardownOrganizationCloud", () => {
	beforeEach(() => {
		log = [];
		workspaceRows = new Map([["ws-1", { provider: "vercel", box: "box-1" }]]);
		environmentRows = new Map([["env-1", ["env-golden", "envb-kept"]]]);
		devRows = new Map();
		failDev = null;
		fileRows = ["file-1", "file-2"];
		clock = 0;
		failSettle = null;
		failBox = null;
		production = true;
		onFileBatch = () => {};
		onBoxDelete = () => {};
	});

	test("settles usage, then deletes each box before its row, the environment boxes before their row, and the file objects before their rows", async () => {
		expect(await teardown()).toBe("done");
		expect(log).toEqual([
			"settle",
			"archive ws-1",
			"box.delete box-1",
			"row.delete ws-1",
			"box.delete env-golden",
			"box.delete envb-kept",
			"environment.delete env-1",
			"objects.delete 2",
			"files.delete 2",
		]);
	});

	test("an unsettled organization keeps every box and row", async () => {
		failSettle = new Error("autumn down");

		await expect(teardown()).rejects.toThrow("autumn down");
		expect(log).toEqual(["settle"]);
	});

	test("a box that fails to delete keeps its row and fails the teardown", async () => {
		workspaceRows.set("ws-2", { provider: "vercel", box: "box-2" });
		failBox = "box-1";

		await expect(teardown()).rejects.toThrow("1 cloud deletes");
		expect([...workspaceRows.keys()]).toEqual(["ws-1"]);
		expect(environmentRows.size).toBe(1);
		expect(fileRows).toHaveLength(2);
	});

	test("a Dev's box and session logs go before its row; one that fails keeps its row and fails the teardown", async () => {
		devRows = new Map([
			["dev-1", ["session-1", "session-2"]],
			["dev-2", []],
		]);
		failDev = "dev-2";

		await expect(teardown()).rejects.toThrow("1 cloud deletes");
		expect(log.filter((line) => line.startsWith("dev."))).toEqual([
			"dev.destroy dev-1 session-1,session-2",
			"dev.delete dev-1",
		]);
		expect([...devRows.keys()]).toEqual(["dev-2"]);

		failDev = null;
		expect(await teardown()).toBe("done");
		expect(devRows.size).toBe(0);
	});

	test("a re-run does not delete the boxes of an environment already done", async () => {
		environmentRows.set("env-2", ["env-2-golden"]);
		failBox = "env-2-golden";
		await expect(teardown()).rejects.toThrow("1 cloud deletes");

		failBox = null;
		log = [];
		expect(await teardown()).toBe("done");
		expect(log.filter((line) => line.startsWith("box."))).toEqual([
			"box.delete env-2-golden",
		]);
	});

	test("a workspace made while the teardown ran gets its box deleted before the teardown is done", async () => {
		onFileBatch = () => {
			if (!log.includes("archive ws-late")) {
				workspaceRows.set("ws-late", { provider: "vercel", box: "box-late" });
			}
		};

		expect(await teardown()).toBe("done");
		expect(log).toContain("box.delete box-late");
		expect(workspaceRows.size).toBe(0);
	});

	test("a workspace made during the workspace deletes is settled, then deleted before the environments", async () => {
		const deleteRow = deps.deleteWorkspaceRow;
		const late: TeardownDeps = {
			...deps,
			deleteWorkspaceRow: async (id) => {
				await deleteRow(id);
				if (id === "ws-1") {
					workspaceRows.set("ws-late", { provider: "vercel", box: "box-late" });
				}
			},
		};

		expect(await teardownOrganizationCloud(ORG, { deps: late })).toBe("done");
		expect(log.slice(0, log.indexOf("row.delete ws-late") + 1)).toEqual([
			"settle",
			"archive ws-1",
			"box.delete box-1",
			"row.delete ws-1",
			"settle",
			"archive ws-late",
			"box.delete box-late",
			"row.delete ws-late",
		]);
		expect(log.indexOf("row.delete ws-late")).toBeLessThan(
			log.indexOf("environment.delete env-1"),
		);
	});

	test("past its deadline it reports incomplete and leaves the rest for the next run", async () => {
		clock = 10;

		expect(await teardown(5)).toBe("incomplete");
		expect(log).toEqual(["settle"]);
		expect(workspaceRows.has("ws-1")).toBe(true);
	});

	test("an environment whose boxes run past the deadline keeps its row and the rest of its boxes", async () => {
		onBoxDelete = (name) => {
			if (name === "env-golden") clock = 10;
		};

		expect(await teardown(5)).toBe("incomplete");
		expect(log).not.toContain("box.delete envb-kept");
		expect(environmentRows.has("env-1")).toBe(true);
	});

	test("on a local stack (VERCEL_ENV unset) it makes no provider or billing call", async () => {
		devRows.set("dev-1", ["session-1"]);
		const { providerCallsAllowed: _gate, ...local } = deps;

		expect(await teardownOrganizationCloud(ORG, { deps: local })).toBe("done");
		expect(
			log.filter((line) => /^(settle|box\.|dev\.destroy|objects\.)/.test(line)),
		).toEqual([]);
	});

	test("outside production it makes no provider or billing call", async () => {
		production = false;

		expect(await teardown()).toBe("done");
		expect(
			log.filter((line) => /^(settle|box\.|objects\.)/.test(line)),
		).toEqual([]);
		expect(workspaceRows.size).toBe(0);
	});
});

describe("environmentBoxes", () => {
	test("lists the fork golden once and every box each build may hold, its template box too", () => {
		expect(
			environmentBoxes({ sourceKind: "fork", sourceRef: "envb-aaa" }, [
				{ id: "aaa", goldenRef: "envb-aaa" },
				{ id: "bbb", goldenRef: null },
			]),
		).toEqual([
			"envb-aaa",
			"envb-aaa-fresh",
			"envb-aaa-tpl",
			"envb-bbb",
			"envb-bbb-fresh",
			"envb-bbb-tpl",
		]);
	});

	test("never lists a shared image source", () => {
		expect(
			environmentBoxes({ sourceKind: "image", sourceRef: "shared-image" }, []),
		).toEqual([]);
	});
});
