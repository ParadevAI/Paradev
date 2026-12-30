import { beforeEach, describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { CLOUD_WORKSPACE_NOT_STARTED_KEY } from "@superset/shared/sandbox/access";
import { TRPCError } from "@trpc/server";
import { stub } from "../../../test/stub";
import { tableRow } from "../../../test/table-row";
import * as analytics from "../../lib/analytics";
import * as attachments from "../../lib/attachments";
import * as plan from "../../lib/billing/plan";
import * as guards from "../../lib/cloud-guards";
import * as githubUser from "../../lib/github-user";
import * as realtime from "../../lib/realtime";
import * as sandbox from "../../lib/sandbox";
import * as userSettings from "../../lib/user-settings";
import * as workspaceAccess from "../../lib/workspace-access";
import * as chatMoves from "../chat-move/utils/failChatMovesTo";
import * as queuedMoves from "../chat-move/utils/queueChatMove";
import * as access from "./access";
import * as activity from "./activity";
import * as environmentSource from "./environment-source";
import * as hasCloudWorkspaces from "./has-cloud-workspaces";
import * as jobs from "./jobs";
import * as meter from "./meter";
import * as priorDays from "./prior-cloud-days";
import * as reap from "./reap";
import * as sandboxExpiry from "./sandbox-expiry";
import * as sandboxSleep from "./sandbox-sleep";
import * as wake from "./wake";

const WORKSPACE_ID = "0b8f4c1e-2a3d-4e5f-8a9b-1c2d3e4f5a6b";
const ROW = {
	...tableRow(cloudWorkspaces, "null"),
	createdByUserId: "user-1",
	id: WORKSPACE_ID,
	organizationId: "org-1",
	status: "awake",
	provider: "vercel",
	providerSandboxId: "box-1",
	machineSize: "large",
};

let running = false;
let starting = false;
let boxVcpus = 8;
let restartedWith: string[] = [];

const ENVIRONMENT_ID = "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b";
const NO_CLOUD_ORG_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const NO_CLOUD_ORG_WITH_ROWS_ID = "2f3e4d5c-6b7a-4980-8a1b-2c3d4e5f6a7b";
const NO_CLOUD_ORG_IDS = [NO_CLOUD_ORG_ID, NO_CLOUD_ORG_WITH_ROWS_ID];
let inserted: unknown[] = [];
let updated: unknown[] = [];
const TAKEN_ID = "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
let queuedJobs: { launch?: { surface?: string; effort?: string } }[] = [];
let environmentSize: string | null = null;
let environmentVersion = 2;
let sizeLookups: (string | null | undefined)[] = [];

let foundRow: Record<string, unknown> = ROW;
stub(db.query.cloudWorkspaces, {
	findFirst: async () => foundRow,
	findMany: async () => [
		{ ...ROW, status: "provisioning", sandboxUrl: null },
		{ ...ROW, id: "other-org-row", organizationId: "org-2" },
		{ ...ROW, id: "no-cloud-row", organizationId: "org-3" },
	],
});
stub(db.query.environments, {
	findFirst: async () => ({
		id: ENVIRONMENT_ID,
		scope: "organization",
		machineSize: environmentSize,
		version: environmentVersion,
	}),
});
stub(db.query.users, {
	findFirst: async () => ({ id: "user-1", name: "Ana", image: null }),
});
stub(db, {
	update: () => ({
		set: (values: Record<string, unknown>) => {
			updated.push(values);
			return {
				where: () => ({ returning: async () => [{ ...ROW, ...values }] }),
			};
		},
	}),
	insert: () => ({
		values: (values: Record<string, unknown> | unknown[]) => {
			if (!Array.isArray(values) && values.id === TAKEN_ID) {
				return { onConflictDoNothing: () => ({ returning: async () => [] }) };
			}
			inserted.push(values);
			return Object.assign(Promise.resolve(), {
				returning: async () => [{ ...ROW, ...values }],
				onConflictDoNothing: () => ({
					returning: async () => [{ ...ROW, ...values }],
				}),
			});
		},
	}),
});
stub(githubUser, { githubUserTokenFor: async () => null });
stub(attachments, { anchorAttachments: async () => {} });
stub(activity, { recordCloudWorkspaceActivity: async () => {} });
stub(workspaceAccess, { pushWorkspaceAccess: () => {} });
stub(userSettings, { acpChatEnabled: async () => true });
stub(jobs, {
	publishCloudWorkspaceJob: async (job: { body: (typeof queuedJobs)[0] }) => {
		queuedJobs.push(job.body);
	},
});
stub(guards, {
	assertMember: async () => {},
	isMember: async (_ctx: unknown, organizationId: string) =>
		organizationId !== "org-2",
	cloudAccess: async (_ctx: unknown, organizationId: string) => ({
		enabled: organizationId === "org-1",
		account: "",
	}),
	assertCloudAccess: async (_ctx: unknown, organizationId: string) => {
		if (NO_CLOUD_ORG_IDS.includes(organizationId)) {
			throw new TRPCError({ code: "FORBIDDEN", message: "not enabled" });
		}
	},
});
stub(access, { canOpenWorkspace: async () => true });
stub(plan, {
	resolveMachineSize: async (_: string, name: string | null | undefined) => {
		sizeLookups.push(name);
		return name === "xlarge"
			? { name, vcpus: 16 }
			: name == null
				? { name: "medium", vcpus: 4 }
				: null;
	},
});
stub(meter, {
	assertMayBoot: async () => {},
	queueSettleWorkspace: async () => {},
	settleWorkspaceNow: async () => {},
});
let recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
let endedBoots: unknown[] = [];
stub(sandboxSleep, {
	recordSandboxAsleep: async (
		id: string,
		stopped: { sessionId: string | null },
	) => {
		recordedAsleep.push([id, { sessionId: stopped.sessionId }]);
	},
	recordBootEnd: async (
		scope: { cloudWorkspaceId: string },
		ended: unknown,
	) => {
		endedBoots.push([scope.cloudWorkspaceId, ended]);
	},
});
stub(reap, {
	queueReap: async () => {
		throw new Error("queue down");
	},
	reapWorkspaceFiles: async () => {},
});
stub(queuedMoves, { queueChatMovesTo: async () => {} });
stub(chatMoves, { failChatMovesTo: async () => {} });
stub(sandboxExpiry, { recordSandboxAwake: async () => {} });
const FORWARD = {
	port: 5173,
	localPort: 5174,
	since: 1,
	user: { id: "user-1", name: "Ana", image: null },
};
stub(realtime, {
	nudge: () => {},
	readWorkspaceForwards: async () => [FORWARD],
});
let describing = 0;
let peakDescribing = 0;
let describeHeld: Promise<void> | null = null;
stub(sandbox, {
	describeSandbox: async () => {
		describing += 1;
		peakDescribing = Math.max(peakDescribing, describing);
		await describeHeld;
		describing -= 1;
		return {
			hostTarget: "https://box-1.example",
			vcpus: boxVcpus,
			session: {
				state: running ? "running" : starting ? "starting" : "stopped",
				id: "session_1",
				endsAt: running ? new Date(Date.now() + 60_000) : null,
			},
		};
	},
	mintSandboxGateAccess: async (args: { target?: string }) => {
		mintedTargets.push(args.target);
		return {
			url: "https://gate.example",
			token: "ticket",
			expiresAt: new Date(Date.now() + 60_000),
		};
	},
	stopAndSnapshot: async () => ({ sessionId: "session_1" }),
	deleteSandbox: async () => {},
	environmentRepositoryRows: async () => [
		{ id: "repo-1", defaultBranch: "main" },
	],
	primaryRepository: (rows: unknown[]) => rows[0],
	recordWorkspaceRepositories: async () => {},
	workspaceBranchName: () => "paradev/ws-1",
});
const mintedTargets: (string | undefined)[] = [];
let wakeFailure: Error | null = null;
stub(wake, {
	wakeCloudWorkspace: async () => {
		if (wakeFailure) throw wakeFailure;
		if (!running) return null;
		return {
			hostTarget: "https://box-1.example",
			agentsToRestart: [],
			agentCredentialsChanged: false,
		};
	},
	restartCloudWorkspace: async (row: { machineSize: string }) => {
		restartedWith.push(row.machineSize);
		boxVcpus = 16;
		return {
			hostTarget: "https://box-1.example",
			agentsToRestart: [],
			agentCredentialsChanged: false,
		};
	},
});

const captured: { event: string; properties: Record<string, unknown> }[] = [];
stub(analytics.posthog, {
	capture: (event: (typeof captured)[number]) => {
		captured.push(event);
	},
	flush: async () => {},
});
stub(priorDays, { priorCloudWorkspaceDays: async () => 0 });
stub(environmentSource, {
	environmentSource: async () => ({ projectId: null, repositoryId: null }),
});
stub(hasCloudWorkspaces, {
	organizationHasCloudWorkspaces: async (organizationId: string) =>
		organizationId === NO_CLOUD_ORG_WITH_ROWS_ID,
});

const { cloudWorkspaceRouter } = await import("./cloud-workspace");
const { createCallerFactory, createTRPCContext, createTRPCRouter } =
	await import("../../trpc");

const caller = createCallerFactory(
	createTRPCRouter({ cloudWorkspace: cloudWorkspaceRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user-1", email: "user@example.com" },
			session: { activeOrganizationId: "org-1" },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
);

const callerAs = (client: string | null) =>
	createCallerFactory(
		createTRPCRouter({ cloudWorkspace: cloudWorkspaceRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: "user-1", email: "user@example.com" },
				session: { activeOrganizationId: NO_CLOUD_ORG_ID },
			} as never,
			auth: {} as never,
			headers: new Headers(client ? { "x-superset-client": client } : {}),
			sandboxCaller: null,
		}),
	);

beforeEach(() => {
	foundRow = ROW;
	peakDescribing = 0;
	describeHeld = null;
	running = false;
	starting = false;
	boxVcpus = 8;
	restartedWith = [];
	recordedAsleep = [];
	endedBoots = [];
	inserted = [];
	updated = [];
	queuedJobs = [];
	environmentSize = null;
	environmentVersion = 2;
	sizeLookups = [];
	captured.length = 0;
});

describe("cloudWorkspace.create", () => {
	const create = (input: Record<string, unknown>) =>
		caller.cloudWorkspace.create({
			organizationId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
			environmentId: ENVIRONMENT_ID,
			machineSize: "xlarge",
			...input,
		} as never);

	test("files the new workspace under the caller's tags", async () => {
		const row = await create({ tags: ["Fleet", "migration"] });
		expect(inserted).toContainEqual([
			expect.objectContaining({ tag: "fleet", createdByUserId: "user-1" }),
			expect.objectContaining({ tag: "migration", createdByUserId: "user-1" }),
		]);
		expect(row.tags).toEqual(["fleet", "migration"]);
	});

	test("opens a chat that carries the agent's effort and mode to the box", async () => {
		const row = await create({
			agent: "claude",
			prompt: "Fix the build",
			effort: "high",
			mode: "plan",
		});
		expect(queuedJobs[0]).toMatchObject({
			providerSandboxId: expect.stringMatching(/^ws-/),
		});
		expect(queuedJobs[0]?.launch).toMatchObject({
			surface: "chat",
			effort: "high",
			mode: "plan",
		});
		expect(row.initialLaunch).toMatchObject({ surface: "chat" });
	});

	test("a create with an id that already exists fails and writes nothing to that workspace", async () => {
		await expect(
			create({ id: TAKEN_ID, agent: "claude", prompt: "Fix the build" }),
		).rejects.toMatchObject({
			code: "INTERNAL_SERVER_ERROR",
			message: "Could not record cloud workspace",
		});
		expect({ inserted, updated, queuedJobs }).toEqual({
			inserted: [],
			updated: [],
			queuedJobs: [],
		});
	});

	test("sends a person's create to analytics as a cloud workspace", async () => {
		await create({});
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(captured).toEqual([
			expect.objectContaining({
				event: "workspace_created",
				properties: expect.objectContaining({
					workspace_id: expect.any(String),
					host_kind: "cloud",
					trigger: "user",
					prior_cloud_workspace_days: 0,
				}),
			}),
		]);
	});

	test("sends the project the client picked and the environment", async () => {
		await create({ analyticsProjectId: "project-7" });
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(captured).toEqual([
			expect.objectContaining({
				properties: expect.objectContaining({
					project_id: "project-7",
					environment_id: ENVIRONMENT_ID,
				}),
			}),
		]);
	});

	test("sends a create that fails, with its reason", async () => {
		await expect(create({ id: TAKEN_ID })).rejects.toMatchObject({
			code: "INTERNAL_SERVER_ERROR",
		});
		expect(captured).toEqual([
			expect.objectContaining({
				event: "workspace_create_failed",
				properties: expect.objectContaining({ reason: "other" }),
			}),
		]);
	});

	test("answers a ticket only to a caller that named its own id", async () => {
		const named = await create({ id: WORKSPACE_ID });
		expect(named).toMatchObject({
			id: WORKSPACE_ID,
			ticket: { url: expect.any(String), token: expect.any(String) },
		});
		expect("ticket" in (await create({}))).toBe(false);
	});

	test("boots at the environment's size when the create names none", async () => {
		environmentSize = "xlarge";
		const row = await create({ machineSize: undefined });
		expect(row.machineSize).toBe("xlarge");
	});

	test("falls back to the organization's default when the environment's size is no longer offered", async () => {
		environmentSize = "2xlarge";
		const row = await create({ machineSize: undefined });
		expect(sizeLookups).toEqual(["2xlarge", undefined]);
		expect(row.machineSize).toBe("medium");
	});

	test("refuses a size the caller names that the plan does not offer, whatever the environment's", async () => {
		environmentSize = "xlarge";
		await expect(create({ machineSize: "2xlarge" })).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});

	test("refuses an environment from before drives, and records nothing", async () => {
		environmentVersion = 1;
		const error = await create({}).catch((e) => e);
		expect(error.code).toBe("PRECONDITION_FAILED");
		expect(error.cause.i18nKey).toBe(
			"serverError.cloudWorkspace.environmentPredatesDrives",
		);
		expect(inserted).toEqual([]);
		expect(queuedJobs).toEqual([]);
	});
});

describe("cloudWorkspace.setMachineSize", () => {
	test("restarts a running box at the new size, and leaves a stopped one for its next wake", async () => {
		const stopped = await caller.cloudWorkspace.setMachineSize({
			id: WORKSPACE_ID,
			machineSize: "xlarge",
		});
		expect(stopped).toMatchObject({ restarted: false, boxVcpus: 8 });
		expect(restartedWith).toEqual([]);

		running = true;
		const restarted = await caller.cloudWorkspace.setMachineSize({
			id: WORKSPACE_ID,
			machineSize: "xlarge",
		});
		expect(restarted).toMatchObject({
			restarted: true,
			vcpus: 16,
			boxVcpus: 16,
		});
		expect(restartedWith).toEqual(["xlarge"]);
	});

	test("leaves a running box alone when it already runs at that size", async () => {
		running = true;
		boxVcpus = 16;
		const result = await caller.cloudWorkspace.setMachineSize({
			id: WORKSPACE_ID,
			machineSize: "xlarge",
		});
		expect(result).toMatchObject({ restarted: false, boxVcpus: 16 });
		expect(restartedWith).toEqual([]);
	});

	test("refuses a size the organization does not offer", async () => {
		await expect(
			caller.cloudWorkspace.setMachineSize({
				id: WORKSPACE_ID,
				machineSize: "2xlarge",
			}),
		).rejects.toThrow('Machine size "2xlarge" is not available');
	});
});

describe("cloudWorkspace.applySignIns", () => {
	test("hands sign-ins to a running box, and leaves a stopped one for its next wake", async () => {
		expect(
			await caller.cloudWorkspace.applySignIns({ id: WORKSPACE_ID }),
		).toEqual({ applied: false });

		running = true;
		expect(
			await caller.cloudWorkspace.applySignIns({ id: WORKSPACE_ID }),
		).toEqual({ applied: true });
	});
});

describe("cloudWorkspace.sleep", () => {
	test("records asleep only for the session it stopped", async () => {
		running = true;
		expect(await caller.cloudWorkspace.sleep({ id: WORKSPACE_ID })).toEqual({
			stopped: true,
		});
		expect(recordedAsleep).toEqual([
			[WORKSPACE_ID, { sessionId: "session_1" }],
		]);
	});
});

describe("cloudWorkspace.sleep ends the boot", () => {
	test("as the user's stop, for the session it stopped", async () => {
		running = true;
		await caller.cloudWorkspace.sleep({ id: WORKSPACE_ID });
		expect(endedBoots).toEqual([
			[WORKSPACE_ID, { sessionId: "session_1", reason: "user", box: "box-1" }],
		]);
	});
});

describe("an address read that finds the box stopped", () => {
	test("labels the boot idle when the recorded expiry has passed", async () => {
		Object.assign(ROW, { sandboxExpiresAt: new Date(Date.now() - 60_000) });
		try {
			expect(await caller.cloudWorkspace.sleep({ id: WORKSPACE_ID })).toEqual({
				stopped: false,
			});
		} finally {
			Object.assign(ROW, { sandboxExpiresAt: null });
		}
		expect(endedBoots).toEqual([
			[WORKSPACE_ID, { sessionId: "session_1", reason: "idle", box: "box-1" }],
		]);
	});

	test("records nothing for a session that is still starting", async () => {
		starting = true;
		Object.assign(ROW, { sandboxExpiresAt: new Date(Date.now() - 60_000) });
		try {
			await caller.cloudWorkspace.sleep({ id: WORKSPACE_ID });
		} finally {
			Object.assign(ROW, { sandboxExpiresAt: null });
		}
		expect(endedBoots).toEqual([]);
		expect(recordedAsleep).toEqual([]);
	});
});

test("shared access does not grant cloud archive or restore", async () => {
	foundRow = { ...ROW, createdByUserId: "another-user", visibility: "org" };
	await expect(
		caller.cloudWorkspace.delete({ id: WORKSPACE_ID }),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
	foundRow = { ...foundRow, status: "archived" };
	await expect(
		caller.cloudWorkspace.unarchive({ id: WORKSPACE_ID }),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
});

describe("cloudWorkspace.delete when the reap cannot be queued", () => {
	test("archive only sets a status: it ends no boot and deletes nothing", async () => {
		endedBoots = [];
		expect(await caller.cloudWorkspace.delete({ id: WORKSPACE_ID })).toEqual({
			deleted: true,
		});
		expect(endedBoots).toEqual([]);
	});
});

describe("cloudWorkspace.forwards", () => {
	const boxCaller = createCallerFactory(
		createTRPCRouter({ cloudWorkspace: cloudWorkspaceRouter }),
	)(
		createTRPCContext({
			session: {
				user: { id: "user-1", email: "user@example.com" },
				session: { activeOrganizationId: "org-1" },
			} as never,
			auth: {} as never,
			headers: new Headers(),
			sandboxCaller: {
				workspaceId: WORKSPACE_ID,
				organizationId: "org-1",
				userId: "user-1",
			},
		}),
	);

	test("a box reads its own workspace's forwards", async () => {
		expect(
			await boxCaller.cloudWorkspace.forwards({ id: WORKSPACE_ID }),
		).toEqual({ forwards: [FORWARD] });
	});

	test("a box cannot read another workspace's forwards", async () => {
		expect(
			boxCaller.cloudWorkspace.forwards({
				id: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});

describe("cloudWorkspace.access in one large batch", () => {
	test("addresses a few workspaces at a time, and a wake is not held behind them", async () => {
		let release = () => {};
		describeHeld = new Promise((resolve) => {
			release = resolve;
		});
		const addresses = Array.from({ length: 64 }, () =>
			caller.cloudWorkspace.access({ id: WORKSPACE_ID }),
		);
		await Bun.sleep(0);
		running = true;
		const woken = await caller.cloudWorkspace.access({
			id: WORKSPACE_ID,
			wake: true,
		});
		expect(woken.running).toBe(true);
		release();
		const granted = await Promise.all(addresses);
		expect(granted).toHaveLength(64);
		expect(peakDescribing).toBeLessThanOrEqual(8);
	});
});

describe("cloudWorkspace.access with wake, past the wake deadline", () => {
	test("answers the could-not-start key", async () => {
		wakeFailure = new sandbox.CloudWorkspaceNotStartedError();
		const error = await caller.cloudWorkspace
			.access({ id: WORKSPACE_ID, wake: true })
			.catch((e) => e);
		wakeFailure = null;
		expect(error.code).toBe("TIMEOUT");
		expect(error.message).toBe("The cloud workspace could not start");
		expect(error.cause.i18nKey).toBe(CLOUD_WORKSPACE_NOT_STARTED_KEY);
	});
});

describe("cloudWorkspace.tickets", () => {
	test("tickets a box still being made without a target, skips rows in an organization the caller is not in or has no cloud access in, and asks neither the provider nor a wake", async () => {
		mintedTargets.length = 0;
		running = true;
		const { tickets } = await caller.cloudWorkspace.tickets({
			ids: [WORKSPACE_ID, "4c9e0b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d"],
		});
		expect(tickets.map((ticket) => ticket.id)).toEqual([WORKSPACE_ID]);
		expect(mintedTargets).toEqual([undefined]);
		expect(peakDescribing).toBe(0);
	});
});

describe("cloudWorkspace.list for an organization without cloud access", () => {
	const listAs = (client: string | null, organizationId: string) =>
		callerAs(client).cloudWorkspace.list({ organizationId });

	test("answers desktop with an empty list when the organization has no cloud workspaces", async () => {
		expect(await listAs("desktop/2.0.19", NO_CLOUD_ORG_ID)).toEqual([]);
	});

	test("still refuses desktop when the organization has cloud workspaces", async () => {
		const error = await listAs(
			"desktop/2.0.19",
			NO_CLOUD_ORG_WITH_ROWS_ID,
		).catch((e) => e);
		expect(error.code).toBe("FORBIDDEN");
	});

	test("still refuses every other client", async () => {
		for (const client of ["cli/2.0.19", "mobile/1.3.0", "sdk/0.0.1", null]) {
			const error = await listAs(client, NO_CLOUD_ORG_ID).catch((e) => e);
			expect(error.code).toBe("FORBIDDEN");
		}
	});
});

describe("cloudWorkspace.unarchive of a row whose box still exists", () => {
	const archived = {
		...ROW,
		status: "archived",
		deletedAt: new Date(),
		sandboxSessionId: "old-session",
		sandboxExpiresAt: new Date(Date.now() + 60000),
	};

	test("a row with a drive comes back on its box: awake, recorded and watched while it runs, asleep when it stopped; a row without one is provisioned on a new box", async () => {
		foundRow = { ...archived, workspaceDrive: "drive-1" };
		updated = [];
		queuedJobs = [];
		running = true;
		await caller.cloudWorkspace.unarchive({ id: WORKSPACE_ID });
		expect(queuedJobs).toEqual([
			expect.objectContaining({ cloudWorkspaceId: WORKSPACE_ID }),
		]);
		running = false;
		await caller.cloudWorkspace.unarchive({ id: WORKSPACE_ID });
		expect(updated).toEqual([
			expect.objectContaining({
				status: "awake",
				sandboxUrl: "https://box-1.example",
				sandboxSessionId: "session_1",
				sandboxExpiresAt: expect.any(Date),
			}),
			expect.objectContaining({ status: "asleep" }),
		]);
		expect(updated[1]).not.toHaveProperty("sandboxUrl");
		expect(queuedJobs).toHaveLength(1);

		foundRow = { ...archived, workspaceDrive: null };
		updated = [];
		queuedJobs = [];
		expect(await caller.cloudWorkspace.unarchive({ id: WORKSPACE_ID })).toEqual(
			{ unarchived: true },
		);
		expect(updated).toEqual([
			expect.objectContaining({
				status: "provisioning",
				sandboxUrl: null,
				sandboxSessionId: null,
				sandboxExpiresAt: null,
			}),
		]);
		expect(updated[0]).not.toMatchObject({ providerSandboxId: "box-1" });
		expect(queuedJobs).toEqual([
			expect.objectContaining({ cloudWorkspaceId: WORKSPACE_ID }),
		]);
		foundRow = ROW;
	});

	test("a row whose box is still starting is refused as retryable, and left archived", async () => {
		foundRow = { ...archived, workspaceDrive: "drive-1" };
		updated = [];
		starting = true;
		const error = await caller.cloudWorkspace
			.unarchive({ id: WORKSPACE_ID })
			.catch((e) => e);
		expect(error).toMatchObject({
			code: "TIMEOUT",
			message: "Cloud workspace is still starting",
		});
		expect(updated).toEqual([]);
		foundRow = ROW;
	});

	test("a row to be provisioned again on an environment from before drives is refused, and left archived", async () => {
		foundRow = { ...archived, workspaceDrive: null };
		environmentVersion = 1;
		updated = [];
		queuedJobs = [];
		const error = await caller.cloudWorkspace
			.unarchive({ id: WORKSPACE_ID })
			.catch((e) => e);
		expect(error.code).toBe("PRECONDITION_FAILED");
		expect(error.cause.i18nKey).toBe(
			"serverError.cloudWorkspace.environmentPredatesDrives",
		);
		expect(updated).toEqual([]);
		expect(queuedJobs).toEqual([]);
		foundRow = ROW;
	});
});
