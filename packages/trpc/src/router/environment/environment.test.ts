import { beforeEach, describe, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { cloudWorkspaces, environments } from "@superset/db/schema";
import { stub } from "../../../test/stub";
import { tableRow } from "../../../test/table-row";
import * as plan from "../../lib/billing/plan";
import * as guards from "../../lib/cloud-guards";
import * as sandbox from "../../lib/sandbox";
import * as environmentBuild from "../../lib/sandbox/environment-build";
import { userError } from "../../trpc";
import * as access from "../cloud-workspace/access";
import * as sandboxSleep from "../cloud-workspace/sandbox-sleep";
import * as wake from "../cloud-workspace/wake";
import * as integration from "../integration/utils";
import * as currentBundle from "./current-bundle";
import * as limit from "./limit";

const ENVIRONMENT_ID = "6f7a8b9c-0d1e-4f2a-8b3c-4d5e6f7a8b9c";
const ORGANIZATION_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const WORKSPACE_ID = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const REPOSITORY_ID = "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f";
const OTHER_REPOSITORY_ID = "4d5e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a";

let environment: Record<string, unknown> = {};
let isAdmin = false;
let written: Record<string, unknown>[] = [];
let runningBuilds: Record<string, unknown>[] = [];
let configMatches = true;
let reapplied: unknown[] = [];
let workspaceDrive: string | null = null;

stub(db.query.environments, { findFirst: async () => environment });
stub(db.query.environmentBuilds, {
	findMany: async () => runningBuilds,
	findFirst: async () => undefined,
});
stub(db, {
	update: () => ({
		set: (values: Record<string, unknown>) => {
			written.push(values);
			return {
				where: () => ({
					returning: async () =>
						configMatches ? [{ ...environment, ...values }] : [],
				}),
			};
		},
	}),
});
stub(guards, {
	isMember: async () => true,
	assertMember: async () => {},
	assertCloudAccess: async () => {},
});
stub(integration, {
	verifyOrgAdmin: async () => {
		if (!isAdmin) {
			throw userError({
				code: "FORBIDDEN",
				message: "Admin access required",
				i18nKey: "serverError.integration.adminAccessRequired",
			});
		}
	},
});
stub(access, {
	loadVisibleWorkspace: async () => ({
		id: WORKSPACE_ID,
		organizationId: ORGANIZATION_ID,
		environmentId: ENVIRONMENT_ID,
		status: "awake",
		baseBranch: "main",
		branch: "main",
		provider: "vercel",
		providerSandboxId: "ws-a",
		workspaceDrive,
	}),
});
stub(sandbox, {
	workspaceRepositories: async () => [],
	environmentRepositoryRows: async () => [{ id: REPOSITORY_ID }] as never,
	queueRulesReapply: async (scope: unknown) => {
		reapplied.push(scope);
	},
});
stub(plan, {
	resolveMachineSize: async (_: string, name: string | null | undefined) =>
		name === "large" || name == null
			? { name: name ?? "medium", vcpus: 8 }
			: null,
});

const { environmentRouter } = await import("./environment");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ environment: environmentRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: ORGANIZATION_ID },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

beforeEach(() => {
	environment = {
		...tableRow(environments, "null"),
		id: ENVIRONMENT_ID,
		organizationId: ORGANIZATION_ID,
		scope: "organization",
		createdByUserId: "someone-else",
		sourceKind: "image",
		machineSize: "large",
		primaryRepositoryId: REPOSITORY_ID,
		config: null,
	};
	isAdmin = false;
	written = [];
	runningBuilds = [];
	configMatches = true;
	reapplied = [];
	workspaceDrive = null;
});

describe("environment.update machineSize", () => {
	test("a member who neither created nor administers a shared environment cannot change its size", async () => {
		await expect(
			caller.environment.update({ id: ENVIRONMENT_ID, machineSize: "large" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(written).toEqual([]);
	});

	test("null goes back to the organization's default", async () => {
		isAdmin = true;
		await caller.environment.update({ id: ENVIRONMENT_ID, machineSize: null });
		expect(written).toEqual([{ machineSize: null }]);
	});

	test("refuses a size the plan does not offer", async () => {
		environment.createdByUserId = "user-1";
		await expect(
			caller.environment.update({ id: ENVIRONMENT_ID, machineSize: "2xlarge" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(written).toEqual([]);
	});
});

describe("environment.update config", () => {
	const SETUP = '[setup]\nrun = "cp .env.example .env"\n';

	test("a member who neither created nor administers a shared environment cannot change its config", async () => {
		await expect(
			caller.environment.update({ id: ENVIRONMENT_ID, config: SETUP }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(written).toEqual([]);
	});

	test("a config with only comments is stored as no config, so the repository's file still applies", async () => {
		environment.createdByUserId = "user-1";
		await caller.environment.update({
			id: ENVIRONMENT_ID,
			config: "# nothing yet\n",
		});
		expect(written).toEqual([{ config: null }]);
	});

	test("a changed config is handed to the environment's running boxes; an unchanged one is not", async () => {
		environment.createdByUserId = "user-1";
		environment.config = SETUP;
		await caller.environment.update({ id: ENVIRONMENT_ID, config: SETUP });
		expect(reapplied).toEqual([]);
		await caller.environment.update({ id: ENVIRONMENT_ID, config: null });
		expect(reapplied).toEqual([{ environmentId: ENVIRONMENT_ID }]);
	});

	test("a save over a config someone else changed since the edit began is refused", async () => {
		environment.createdByUserId = "user-1";
		configMatches = false;
		await expect(
			caller.environment.update({
				id: ENVIRONMENT_ID,
				config: SETUP,
				expectedConfig: null,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		expect(reapplied).toEqual([]);
	});
});

describe("environment.update scope", () => {
	test("a member who neither created nor administers a shared environment cannot take it private", async () => {
		environment.createdByUserId = null;
		await expect(
			caller.environment.update({ id: ENVIRONMENT_ID, scope: "personal" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(written).toEqual([]);
	});
});

describe("environment.update name", () => {
	test("a member who neither created nor administers a shared environment cannot rename it", async () => {
		environment.name = "monorepo";
		await expect(
			caller.environment.update({ id: ENVIRONMENT_ID, name: "sandbox" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(written).toEqual([]);
	});

	test("that member can still save with the current name, which desktop 1.37.0 to 2.0.0 send with every save", async () => {
		environment.name = "monorepo";
		await caller.environment.update({ id: ENVIRONMENT_ID, name: "monorepo" });
		expect(written).toEqual([{ name: "monorepo" }]);
	});
});

describe("environment.restore", () => {
	const restore = () =>
		caller.environment.restore({
			environmentId: ENVIRONMENT_ID,
			buildId: "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b",
		});

	test("a member who neither created nor administers a shared environment cannot restore it", async () => {
		await expect(restore()).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("refuses while a build is running, so the build is not failed by the swap", async () => {
		isAdmin = true;
		runningBuilds = [{ status: "running", startedAt: new Date() }];
		await expect(restore()).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

describe("environment.update repositories", () => {
	test("refuses a different set or primary; the same set goes through", async () => {
		environment.createdByUserId = "user-1";
		await expect(
			caller.environment.update({
				id: ENVIRONMENT_ID,
				repositoryIds: [REPOSITORY_ID, OTHER_REPOSITORY_ID],
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			caller.environment.update({
				id: ENVIRONMENT_ID,
				primaryRepositoryId: OTHER_REPOSITORY_ID,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await caller.environment.update({
			id: ENVIRONMENT_ID,
			repositoryIds: [REPOSITORY_ID],
			primaryRepositoryId: REPOSITORY_ID,
			name: "renamed",
		});
		expect(written).toEqual([{ name: "renamed" }]);
	});
});

describe("environment.promote onto an environment", () => {
	test("a member who neither created nor administers a shared environment cannot replace its checkpoint", async () => {
		workspaceDrive = "drive-ws-a";
		await expect(
			caller.environment.promote({
				cloudWorkspaceId: WORKSPACE_ID,
				environmentId: ENVIRONMENT_ID,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		expect(written).toEqual([]);
	});
});

describe("environment.promote of a running workspace", () => {
	const restarted: Array<[string, { sessionId: string | null }]> = [];
	const endedBoots: unknown[] = [];
	const order: string[] = [];
	const inserted: unknown[] = [];
	const updated: Record<string, unknown>[] = [];
	const deleted: string[] = [];
	const pruned: string[] = [];
	let selected: unknown[][] = [];
	let wokenDuringSave = false;
	beforeEach(() => {
		wokenDuringSave = false;
	});
	const query = (rows: unknown[]) => {
		type Query = Promise<unknown[]> & {
			from: () => Query;
			where: () => Query;
			limit: () => Query;
		};
		const chain: Query = Object.assign(Promise.resolve(rows), {
			from: () => chain,
			where: () => chain,
			limit: () => chain,
		});
		return chain;
	};
	stub(sandbox, {
		deleteSandbox: async (name: string) => {
			deleted.push(name);
		},
		stopForDriveFork: async () => {
			order.push("stop");
			return { sessionId: "sess_A" };
		},
		forkDetachedDrive: async (
			_drive: string,
			forkName: (region: string) => string,
		) => {
			order.push("fork");
			if (wokenDuringSave) return null;
			return { templateDrive: forkName("sfo1"), region: "sfo1" };
		},
		scrubTemplateDrive: async () => {
			order.push("scrub");
		},
	});
	stub(environmentBuild, {
		pruneGoldens: async (row: { id: string }) => {
			pruned.push(row.id);
		},
	});
	stub(sandboxSleep, {
		recordBootEnd: async (_scope: unknown, ended: unknown) => {
			endedBoots.push(ended);
		},
	});
	stub(wake, {
		wakeAfterStop: async (
			row: { id: string },
			stopped: { sessionId: string | null },
		) => {
			restarted.push([row.id, stopped]);
			order.push("restart");
			throw userError({
				code: "FORBIDDEN",
				message: "limit reached",
				i18nKey: "serverError.cloudWorkspace.usageLimitReached",
			});
		},
	});
	stub(db, {
		select: () => ({
			from: (table: unknown) => ({
				where: async () =>
					table === cloudWorkspaces
						? [{ providerSandboxId: wokenDuringSave ? "ws-b" : "ws-a" }]
						: [],
			}),
		}),
	});
	stub(limit, { assertEnvironmentCapacity: async () => null });
	stub(currentBundle, { currentBundleSha: async () => "sha" });
	stub(dbWs, {
		transaction: async (run: (tx: unknown) => Promise<unknown>) => {
			const rows = () => [environment];
			const tx = {
				select: () => query(selected.shift() ?? []),
				update: () => ({
					set: (values: Record<string, unknown>) => {
						updated.push(values);
						return {
							where: () => ({
								returning: async () => [{ ...environment, ...values }],
							}),
						};
					},
				}),
				insert: () => ({
					values: (values: unknown) => {
						inserted.push(values);
						return Object.assign(Promise.resolve(), {
							returning: async () => rows(),
						});
					},
				}),
				delete: () => ({ where: async () => {} }),
			};
			const saved = await run(tx);
			order.push("save");
			return saved;
		},
	});

	test("a workspace with no drive is refused before anything is stopped or saved", async () => {
		order.length = 0;
		inserted.length = 0;
		await expect(
			caller.environment.promote({
				cloudWorkspaceId: WORKSPACE_ID,
				name: "Saved",
			}),
		).rejects.toMatchObject({
			code: "PRECONDITION_FAILED",
			cause: { i18nKey: "serverError.environment.workspaceWithoutDrive" },
		});
		expect(order).toEqual([]);
		expect(inserted).toEqual([]);
	});

	test("saves the environment, then starts the box again through the wake path; a refused restart does not fail the promote", async () => {
		workspaceDrive = "drive-ws-a";
		restarted.length = 0;
		environment.config = '[setup]\nrun = "cp .env.example .env"\n';
		await caller.environment.promote({
			cloudWorkspaceId: WORKSPACE_ID,
			name: "Saved",
		});
		expect(restarted).toEqual([[WORKSPACE_ID, { sessionId: "sess_A" }]]);
		expect(inserted).toContainEqual(
			expect.objectContaining({
				name: "Saved",
				config: environment.config,
				machineSize: "large",
				version: 2,
			}),
		);
	});

	test("a checkpoint keeps the snapshot it replaces in history, with that snapshot's repositories, and leaves deleting to retention", async () => {
		workspaceDrive = "drive-ws-a";
		environment.createdByUserId = "user-1";
		environment.sourceKind = "fork";
		environment.sourceRef = "env-old";
		selected = [
			[
				{
					sourceKind: "fork",
					sourceRef: "env-old",
					primaryRepositoryId: OTHER_REPOSITORY_ID,
				},
			],
			[{ repositoryId: OTHER_REPOSITORY_ID }],
			[],
		];
		inserted.length = 0;
		await caller.environment.promote({
			cloudWorkspaceId: WORKSPACE_ID,
			environmentId: ENVIRONMENT_ID,
		});
		expect(inserted).toContainEqual(
			expect.objectContaining({
				goldenRef: "env-old",
				trigger: "promote",
				repositoryIds: [OTHER_REPOSITORY_ID],
				primaryRepositoryId: OTHER_REPOSITORY_ID,
			}),
		);
		expect(deleted).toEqual([]);
		expect(pruned).toEqual([ENVIRONMENT_ID]);
		expect(updated.at(-1)?.version).toBe(2);
	});

	test("a drive workspace is saved as a fork of its drive: the source starts again before the scrub, and the row records the fork with no golden", async () => {
		workspaceDrive = "drive-ws-a";
		order.length = 0;
		inserted.length = 0;
		await caller.environment.promote({
			cloudWorkspaceId: WORKSPACE_ID,
			name: "Saved",
		});
		expect(order).toEqual(["stop", "fork", "restart", "scrub", "save"]);
		expect(inserted).toContainEqual(
			expect.objectContaining({
				name: "Saved",
				sourceKind: "fork",
				sourceRef: expect.stringMatching(/^tpl-[0-9a-f]{8}-[0-9a-f]{8}-sfo1$/),
				region: "sfo1",
				version: 2,
			}),
		);
		expect(inserted).toContainEqual(
			expect.objectContaining({
				trigger: "promote",
				goldenRef: null,
				templateDrive: expect.stringMatching(
					/^tpl-[0-9a-f]{8}-[0-9a-f]{8}-sfo1$/,
				),
			}),
		);
	});

	test("a drive workspace that a wake moved to a new box during the save is refused, and not woken again from the old box", async () => {
		workspaceDrive = "drive-ws-a";
		wokenDuringSave = true;
		order.length = 0;
		restarted.length = 0;
		endedBoots.length = 0;
		inserted.length = 0;
		await expect(
			caller.environment.promote({
				cloudWorkspaceId: WORKSPACE_ID,
				name: "Saved",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
		expect(order).toEqual(["stop", "fork"]);
		expect(restarted).toEqual([]);
		expect(endedBoots).toEqual([{ sessionId: "sess_A", reason: "restarted" }]);
		expect(inserted).toEqual([]);
	});
});

describe("environment.create", () => {
	const inserted: Record<string, unknown>[] = [];
	stub(limit, {
		assertEnvironmentCapacity: async () => null,
		assertEnvironmentCapacityLocked: async () => {},
	});
	stub(currentBundle, { currentBundleSha: async () => "sha" });
	stub(sandbox, {
		loadRepositories: async () => [{ id: REPOSITORY_ID }] as never,
	});
	stub(db, {
		delete: () => ({ where: async () => {} }),
		insert: () => ({ values: async () => {} }),
	});
	stub(dbWs, {
		transaction: async (run: (tx: unknown) => Promise<unknown>) =>
			run({
				insert: () => ({
					values: (values: Record<string, unknown>) => {
						inserted.push(values);
						return { returning: async () => [environment] };
					},
				}),
			}),
	});

	test("a new environment is on drives in any region, with no agents drive lookup", async () => {
		await caller.environment.create({
			organizationId: ORGANIZATION_ID,
			name: "Web",
			repositoryIds: [REPOSITORY_ID],
			primaryRepositoryId: REPOSITORY_ID,
			region: "hnd1",
		});
		expect(inserted).toEqual([
			expect.objectContaining({ region: "hnd1", version: 2 }),
		]);
	});
});
