import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import * as dbUtils from "@superset/db/utils";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import * as guards from "../../lib/cloud-guards";
import * as realtime from "../../lib/realtime";
import * as sandbox from "../../lib/sandbox";
import * as environmentBuild from "../../lib/sandbox/environment-build";
import {
	createCallerFactory,
	createTRPCContext,
	createTRPCRouter,
} from "../../trpc";
import * as failedMoves from "../chat-move/utils/failChatMovesTo";
import * as chatMoves from "../chat-move/utils/queueChatMove";
import * as activity from "./activity";
import * as meter from "./meter";
import {
	type ProvisionCloudWorkspaceInput,
	provisionCloudWorkspace,
	sandboxNameFor,
} from "./provision";
import * as reap from "./reap";
import * as sleep from "./sandbox-sleep";
import * as start from "./start";
import * as transition from "./transition";

const id = "0b8f4c1e-2a3d-4e5f-8a9b-1c2d3e4f5a6b";
const job = { cloudWorkspaceId: id };
const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
afterAll(() => pg.close());

async function read() {
	const [row] = await local
		.select({
			id: cloudWorkspaces.id,
			status: cloudWorkspaces.status,
			providerSandboxId: cloudWorkspaces.providerSandboxId,
			workspaceDrive: cloudWorkspaces.workspaceDrive,
			sandboxExpiresAt: cloudWorkspaces.sandboxExpiresAt,
		})
		.from(cloudWorkspaces);
	return {
		...row,
		organizationId: "org",
		provider: "vercel",
		visibility: "org",
	};
}

const stopped: string[] = [];
const released: unknown[] = [];
const moves: string[] = [];
const queued: ProvisionCloudWorkspaceInput[] = [];
let duringDetach: (drive: string, name: string) => Promise<boolean>;
let duringTemplate: () => Promise<void>;
let failNextRead = false;
let duringFork: () => Promise<void>;
let duringClaim: () => Promise<void>;
let duringAuthorize: () => Promise<void>;
let duringCreate: () => Promise<void>;
let duringStop: () => Promise<void>;
let duringLockWait: () => Promise<void>;
let duringDescribe: () => Promise<void>;
let exists: boolean;
let boots: number;

let lockSeq = 0;
let activeLock = 0;
stub(dbUtils, {
	withConnectionLock: async (_key: string, run: () => Promise<unknown>) => {
		await duringLockWait();
		const previous = activeLock;
		activeLock = ++lockSeq;
		try {
			return await run();
		} finally {
			activeLock = previous;
		}
	},
});
stub(db, { update: local.update.bind(local) });
stub(db.query.cloudWorkspaces, {
	findFirst: async () => {
		if (failNextRead) {
			failNextRead = false;
			throw new Error("lost read");
		}
		return read();
	},
});
stub(db.query.environments, {
	findFirst: async () => ({ version: 2, region: "sfo1", sourceKind: "fork" }),
});
stub(environmentBuild, {
	newWorkspaceTemplate: async () => {
		await duringTemplate();
		return "template";
	},
});
stub(guards, {
	assertMember: async () => {},
	assertCloudAccess: async () => {},
});
stub(activity, { recordCloudWorkspaceActivity: async () => {} });
stub(realtime, { nudge: () => {} });
stub(reap, { queueReap: async () => {} });
stub(start, {
	queueProvision: (input: ProvisionCloudWorkspaceInput) => queued.push(input),
});
stub(sandbox, {
	forkWorkspaceDrive: () => duringFork(),
	waitForDriveDetached: (drive: string, _clock: unknown, name: string) =>
		duringDetach(drive, name),
	sandboxExists: async () => exists,
	describeSandbox: async (name: string) => {
		if (!exists) throw new sandbox.SandboxUnavailableError(name);
		const running = !stopped.includes(name);
		await duringDescribe();
		return {
			hostTarget: "https://box.example",
			running,
			starting: false,
			vcpus: 2,
			expiresAt: null,
			sessionId: "session",
		};
	},
	buildSandboxClaim: async () => {
		await duringClaim();
		return {
			claim: { vcpus: 2 },
			environment: {},
			agentCredentialDigest: "digest",
		};
	},
	provisionSandbox: async ({ name }: { name: string }) => {
		const action = duringCreate;
		duringCreate = async () => {};
		await action();
		return {
			providerSandboxId: name,
			sandboxUrl: "https://box.example",
			hostTarget: "https://box.example",
		};
	},
	settleSandbox: async () => ({ stamps: [], answeredAt: 0 }),
	stopSandbox: async (name: string) => {
		stopped.push(name);
		await duringStop();
		return { sessionId: "session", wasRunning: true };
	},
});
stub(meter, {
	authorizeBoot: async () => {
		await duringAuthorize();
		return { bootId: `boot-${++boots}` };
	},
	attachBootSession: async () => {},
	releaseBoot: async (...args: Parameters<typeof meter.releaseBoot>) =>
		released.push(args),
});
stub(sleep, { recordBootTrace: async () => {} });
stub(failedMoves, { failChatMovesTo: async () => moves.push("failed") });
stub(chatMoves, { queueChatMovesTo: async () => moves.push("queued") });

const { cloudWorkspaceRouter } = await import("./cloud-workspace");
const caller = createCallerFactory(
	createTRPCRouter({ cloudWorkspace: cloudWorkspaceRouter }),
)(
	createTRPCContext({
		session: {
			user: { id: "user", email: "user@example.com" },
			session: { activeOrganizationId: "org" },
		} as never,
		auth: {} as never,
		headers: new Headers(),
		sandboxCaller: null,
	}),
).cloudWorkspace;

beforeEach(async () => {
	await pg.exec(`
		DROP TABLE IF EXISTS cloud_workspaces;
		CREATE TABLE cloud_workspaces (
			id text, organization_id text, status text, provider text, provider_sandbox_id text, sandbox_url text,
			boot_agent_credential_digest text, failure_reason text, failed_at timestamptz, updated_at timestamptz,
			deleted_at timestamptz, drive_name text, version smallint, sandbox_session_id text, sandbox_expires_at timestamptz
		);
		INSERT INTO cloud_workspaces (id, organization_id, status, provider_sandbox_id, drive_name)
		VALUES ('${id}', 'org', 'provisioning', 'box-1', 'drive-1');
	`);
	stopped.length = 0;
	released.length = 0;
	moves.length = 0;
	queued.length = 0;
	boots = 0;
	failNextRead = false;
	duringDetach = async () => true;
	exists = false;
	duringTemplate = duringCreate = duringStop = async () => {};
	duringLockWait = duringDescribe = async () => {};
	duringFork = duringClaim = duringAuthorize = async () => {};
});

async function restore() {
	await caller.delete({ id });
	await caller.unarchive({ id });
	moves.length = 0;
}

test("an old create finishing after undo leaves the replacement to its own job", async () => {
	duringCreate = restore;
	const result = await provisionCloudWorkspace(job);
	const [replacement] = queued;
	if (!replacement) throw new Error("missing replacement");
	expect(replacement.providerSandboxId).toBeDefined();
	expect(replacement.providerSandboxId).not.toBe("box-1");
	expect(result).toBe("skipped");
	expect(await read()).toMatchObject({
		status: "provisioning",
		workspaceDrive: "drive-1",
	});
	expect(stopped).toEqual(["box-1"]);
	expect(released).toEqual([
		["boot-1", "provision_abandoned", { onlyUnattached: false }],
	]);
	expect(moves).toEqual([]);
	expect(await provisionCloudWorkspace(replacement)).toBe("provisioned");
	expect(await read()).toMatchObject({
		status: "awake",
		providerSandboxId: replacement.providerSandboxId,
	});
	expect(moves).toEqual(["queued"]);
});

test("undo waits for the old drive holder before starting the replacement", async () => {
	await restore();
	const [replacement] = queued;
	if (!replacement?.providerSandboxId) throw new Error("missing replacement");
	const order: string[] = [];
	duringDetach = async (drive, name) => {
		order.push(drive, name);
		return true;
	};
	duringCreate = async () => {
		order.push("create");
	};
	expect(await provisionCloudWorkspace(replacement)).toBe("provisioned");
	expect(order).toEqual(["drive-1", replacement.providerSandboxId, "create"]);
	expect(boots).toBe(1);
});

test("a second undo during drive handoff leaves the superseded job without a boot", async () => {
	await restore();
	const [replacement] = queued;
	if (!replacement) throw new Error("missing replacement");
	duringDetach = async () => {
		await restore();
		return true;
	};
	expect(await provisionCloudWorkspace(replacement)).toBe("skipped");
	expect(boots).toBe(0);
	expect(stopped).toEqual([]);
	expect(moves).toEqual([]);
	expect(await read()).toMatchObject({
		status: "provisioning",
		providerSandboxId: queued[1]?.providerSandboxId,
	});
});

test("undo retaining the original sandbox schedules moves that were waiting for startup", async () => {
	exists = true;
	duringCreate = async () => {
		await caller.delete({ id });
		moves.length = 0;
		await caller.unarchive({ id });
	};
	expect(await provisionCloudWorkspace(job)).toBe("skipped");
	expect(await read()).toMatchObject({
		status: "awake",
		providerSandboxId: "box-1",
	});
	expect(moves).toEqual(["queued"]);
	expect(stopped).toEqual([]);
});

test("a failure write whose reply is lost still cleans up the failed box", async () => {
	const fail = transition.failCloudWorkspace;
	const lost = spyOn(transition, "failCloudWorkspace").mockImplementationOnce(
		async (args) => {
			await fail(args);
			throw new Error("lost response");
		},
	);
	duringCreate = async () => {
		throw new Error("provider failure");
	};
	try {
		await expect(provisionCloudWorkspace(job)).rejects.toThrow("lost response");
		expect((await read()).status).toBe("failed");
		expect(stopped).toEqual(["box-1"]);
		expect(released).toEqual([
			["boot-1", "provision_failed", { onlyUnattached: false }],
		]);
		expect(moves).toEqual(["failed"]);
	} finally {
		lost.mockRestore();
	}
});

test("a drive still held at the deadline fails only the replacement without a boot", async () => {
	await restore();
	const [replacement] = queued;
	if (!replacement?.providerSandboxId) throw new Error("missing replacement");
	duringDetach = async () => false;
	expect(await provisionCloudWorkspace(replacement)).toBe("failed");
	expect(boots).toBe(0);
	expect(stopped).toEqual([replacement.providerSandboxId]);
	expect(moves).toEqual(["failed"]);
});

test("cleanup after provider failure is inside the same lock as creation", async () => {
	let authorizing = 0;
	let creating = 0;
	let stopping = 0;
	duringAuthorize = async () => {
		authorizing = activeLock;
	};
	duringCreate = async () => {
		creating = activeLock;
		throw new Error("failed create");
	};
	duringStop = async () => {
		stopping = activeLock;
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect(creating).toBeGreaterThan(0);
	expect(authorizing).toBe(creating);
	expect(stopping).toBe(creating);
	expect(released).toEqual([
		["boot-1", "provision_failed", { onlyUnattached: false }],
	]);
});

test("a failure after undo stops the old box without failing the new chat moves", async () => {
	duringCreate = async () => {
		await restore();
		throw new Error("create failed");
	};
	await provisionCloudWorkspace(job);
	expect(await read()).toMatchObject({ status: "provisioning" });
	expect(stopped).toEqual(["box-1"]);
	expect(moves).toEqual([]);
});

test("two deliveries competing for one hold start the workspace once", async () => {
	let duplicate: string | undefined;
	duringClaim = async () => {
		duringClaim = async () => {};
		duplicate = await provisionCloudWorkspace(job);
	};
	duringAuthorize = async () => {
		if (boots > 0) throw new Error("balance already reserved");
	};
	expect(await provisionCloudWorkspace(job)).toBe("skipped");
	expect(duplicate).toBe("provisioned");
	expect(boots).toBe(1);
	expect((await read()).status).toBe("awake");
	expect(stopped).toEqual([]);
	expect(released).toEqual([]);
});

test("an undo during authorization releases the hold before any create", async () => {
	duringAuthorize = restore;
	let created = false;
	duringCreate = async () => {
		created = true;
	};
	expect(await provisionCloudWorkspace(job)).toBe("skipped");
	expect(created).toBe(false);
	expect(released).toEqual([
		["boot-1", "provision_abandoned", { onlyUnattached: true }],
	]);
	expect((await read()).providerSandboxId).toBe(queued[0]?.providerSandboxId);
});

test("a ready redelivery can provision before a slow drive fork fails", async () => {
	let activeDuringFork: number | undefined;
	let duplicate: string | undefined;
	duringFork = async () => {
		duringFork = async () => {};
		await new Promise<void>((resolve) => setImmediate(resolve));
		activeDuringFork = activeLock;
		duplicate = await provisionCloudWorkspace(job);
		throw new Error("transient fork failure");
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect(activeDuringFork).toBe(0);
	expect(duplicate).toBe("provisioned");
	expect(boots).toBe(1);
	expect((await read()).status).toBe("awake");
	expect(stopped).toEqual([]);
	expect(released).toEqual([]);
});

test("a failed claim drains the fork before acquiring the creator lock", async () => {
	let lockWhileForking: number | undefined;
	duringFork = async () => {
		await new Promise<void>((resolve) => setImmediate(resolve));
		lockWhileForking = activeLock;
	};
	duringClaim = async () => {
		throw new Error("claim failed");
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect(lockWhileForking).toBe(0);
	expect(boots).toBe(0);
});

test("a late claim failure leaves the winner running for undo during the archive grace period", async () => {
	duringClaim = async () => {
		duringClaim = async () => {};
		await provisionCloudWorkspace(job);
		exists = true;
		await caller.delete({ id });
		throw new Error("duplicate claim failed");
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect((await read()).status).toBe("archived");
	expect(await caller.unarchive({ id })).toEqual({ unarchived: true });
	expect((await read()).status).toBe("awake");
	expect(stopped).toEqual([]);
	expect(released).toEqual([]);
});

test("a failed ownership read before creation cannot stop the archived winner", async () => {
	duringClaim = async () => {
		duringClaim = async () => {};
		await provisionCloudWorkspace(job);
		exists = true;
		await caller.delete({ id });
		failNextRead = true;
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect((await read()).status).toBe("archived");
	expect(stopped).toEqual([]);
	expect(released).toEqual([]);
});

test("a duplicate failure after another delivery made the box awake leaves its session running", async () => {
	duringCreate = async () => {
		await provisionCloudWorkspace(job);
		throw new Error("duplicate");
	};
	await provisionCloudWorkspace(job);
	expect(await read()).toMatchObject({
		status: "awake",
		providerSandboxId: "box-1",
	});
	expect(stopped).toEqual([]);
	expect(moves).toEqual(["queued"]);
	expect(released).toEqual([
		["boot-1", "provision_failed", { onlyUnattached: true }],
	]);
});

test("a second successful delivery does not stop the same box or queue moves twice", async () => {
	duringCreate = async () => {
		await provisionCloudWorkspace(job);
	};
	expect(await provisionCloudWorkspace(job)).toBe("skipped");
	expect(stopped).toEqual([]);
	expect(moves).toEqual(["queued"]);
});

test("a stranded job still fails moves and stops its own box after another actor failed the row", async () => {
	duringCreate = async () => {
		await pg.exec("UPDATE cloud_workspaces SET status='failed'");
		throw new Error("create failed");
	};
	await provisionCloudWorkspace(job);
	expect(moves).toEqual(["failed"]);
	expect(stopped).toEqual(["box-1"]);
});

test("undo during an archive stop leaves the stopped box asleep on its drive", async () => {
	duringCreate = async () => {
		await caller.delete({ id });
	};
	duringStop = async () => {
		exists = true;
		await caller.unarchive({ id });
		moves.length = 0;
	};
	await provisionCloudWorkspace(job);
	expect(await read()).toMatchObject({
		status: "asleep",
		providerSandboxId: "box-1",
		workspaceDrive: "drive-1",
	});
	expect(queued).toEqual([]);
	expect(moves).toEqual([]);
});

test("undo reads the box only after the create it overtook has let go of it", async () => {
	await pg.exec("UPDATE cloud_workspaces SET status='archived'");
	exists = true;
	duringLockWait = async () => {
		stopped.push("box-1");
	};
	expect(await caller.unarchive({ id })).toEqual({ unarchived: true });
	expect((await read()).status).toBe("asleep");
});

test("undo writes nothing when the row moved to another box while it read the old one", async () => {
	await pg.exec("UPDATE cloud_workspaces SET status='archived'");
	exists = true;
	duringDescribe = async () => {
		await pg.exec("UPDATE cloud_workspaces SET provider_sandbox_id='box-2'");
	};
	expect(await caller.unarchive({ id })).toEqual({ unarchived: false });
	expect(await read()).toMatchObject({
		status: "archived",
		providerSandboxId: "box-2",
	});
});

test("a delayed backstop does not start a restored workspace using the original launch", async () => {
	const oldJob = { ...job, providerSandboxId: "box-1" };
	await restore();
	expect(await provisionCloudWorkspace(oldJob)).toBe("skipped");
	expect(boots).toBe(0);
	expect(await read()).toMatchObject({ status: "provisioning" });
});

test("a job overtaken before its drive write leaves the replacement drive alone", async () => {
	await pg.exec("UPDATE cloud_workspaces SET drive_name=null");
	duringTemplate = async () => {
		await restore();
		await pg.exec("UPDATE cloud_workspaces SET drive_name='replacement'");
	};
	await provisionCloudWorkspace(job);
	expect((await read()).workspaceDrive).toBe("replacement");
	expect(boots).toBe(0);
});

test("a restored workspace already awake when the old job finishes keeps its box", async () => {
	duringCreate = async () => {
		await restore();
		const [replacement] = queued;
		if (!replacement) throw new Error("missing replacement");
		await provisionCloudWorkspace(replacement);
	};
	expect(await provisionCloudWorkspace(job)).toBe("skipped");
	expect(await read()).toMatchObject({
		status: "awake",
		providerSandboxId: queued[0]?.providerSandboxId,
	});
	expect(stopped).toEqual(["box-1"]);
	expect(moves).toEqual(["queued"]);
});

test("an ordinary provisioning failure stops its box and fails pending moves", async () => {
	duringCreate = async () => {
		throw new Error("create failed");
	};
	expect(await provisionCloudWorkspace(job)).toBe("failed");
	expect((await read()).status).toBe("failed");
	expect(stopped).toEqual(["box-1"]);
	expect(moves).toEqual(["failed"]);
});

test("an untagged original launch cannot run on a replacement box", async () => {
	await restore();
	expect(
		await provisionCloudWorkspace({
			...job,
			launch: { agent: "claude", prompt: "original" },
		}),
	).toBe("skipped");
	expect(boots).toBe(0);
	expect(await provisionCloudWorkspace(job)).toBe("provisioned");
});

test("an untagged original launch still runs on the original box", async () => {
	await pg.query("UPDATE cloud_workspaces SET provider_sandbox_id=$1", [
		sandboxNameFor(id),
	]);
	expect(
		await provisionCloudWorkspace({
			...job,
			launch: { agent: "claude", prompt: "original" },
		}),
	).toBe("provisioned");
});
