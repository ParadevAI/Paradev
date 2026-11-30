import { beforeEach, describe, expect, test } from "bun:test";
import {
	environmentBoxes,
	type TeardownDeps,
	teardownOrganizationCloud,
} from "./teardownOrganizationCloud";

const ORG = "org-1";

let log: string[];
let workspaceRows: Map<string, { provider: string; box: string }>;
let fileRows: string[];
let clock: number;
let failSettle: Error | null;
let failBox: string | null;
let previewDeployment: boolean;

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
	environmentBoxes: async () => [
		{ name: "env-golden", buildId: null },
		{ name: "envb-kept", buildId: "build-kept" },
	],
	markGoldenDeleted: async (buildId) => {
		log.push(`golden.deleted ${buildId}`);
	},
	fileBatch: async (_organizationId, limit) => fileRows.slice(0, limit),
	deleteFileRows: async (ids) => {
		log.push(`files.delete ${ids.length}`);
		fileRows = fileRows.filter((id) => !ids.includes(id));
	},
	deleteSandbox: async (name) => {
		if (name === failBox) throw new Error(`delete ${name} failed`);
		log.push(`box.delete ${name}`);
	},
	deleteObjects: async (keys) => {
		log.push(`objects.delete ${keys.length}`);
	},
	providerDeletesAllowed: () => !previewDeployment,
	now: () => clock,
};

const teardown = (deadline?: number) =>
	teardownOrganizationCloud(ORG, { deadline, deps });

describe("teardownOrganizationCloud", () => {
	beforeEach(() => {
		log = [];
		workspaceRows = new Map([["ws-1", { provider: "vercel", box: "box-1" }]]);
		fileRows = ["file-1", "file-2"];
		clock = 0;
		failSettle = null;
		failBox = null;
		previewDeployment = false;
	});

	test("settles usage, then deletes each box before its row, the goldens, and the file objects before their rows", async () => {
		expect(await teardown()).toBe("done");
		expect(log).toEqual([
			"settle",
			"archive ws-1",
			"box.delete box-1",
			"row.delete ws-1",
			"box.delete env-golden",
			"box.delete envb-kept",
			"golden.deleted build-kept",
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
		expect(fileRows).toHaveLength(2);
	});

	test("past its deadline it reports incomplete and leaves the rest for the next run", async () => {
		clock = 10;

		expect(await teardown(5)).toBe("incomplete");
		expect(log).toEqual(["settle"]);
		expect(workspaceRows.has("ws-1")).toBe(true);
	});

	test("a preview deployment deletes no box or object", async () => {
		previewDeployment = true;

		expect(await teardown()).toBe("done");
		expect(log.filter((line) => /^(box|objects)\./.test(line))).toEqual([]);
		expect(workspaceRows.size).toBe(0);
	});
});

describe("environmentBoxes", () => {
	test("lists fork goldens, undeleted build goldens once, and both boxes a running build may hold", () => {
		expect(
			environmentBoxes({
				goldens: [{ sourceRef: "envb-aaa" }],
				builds: [
					{ id: "aaa", status: "succeeded", goldenRef: "envb-aaa" },
					{ id: "bbb", status: "running", goldenRef: null },
				],
			}),
		).toEqual([
			{ name: "envb-aaa", buildId: "aaa" },
			{ name: "envb-bbb", buildId: null },
			{ name: "envb-bbb-fresh", buildId: null },
		]);
	});
});
