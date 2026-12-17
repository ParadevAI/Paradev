import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	setSystemTime,
	spyOn,
	test,
} from "bun:test";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Sentry from "@sentry/core";
import {
	LEGACY_SAZABI_SENTRY_DSN,
	SANDBOX_PATHS,
} from "@superset/shared/sandbox/contract";
import { APIError, Drive, Sandbox, Snapshot } from "@vercel/sandbox";
import { stub } from "../../../test/stub";
import {
	applyClaimInPlace,
	CloudWorkspaceNotStartedError,
	claimFileWrites,
	DRIVE_INHERITED_IDENTITY,
	deleteDrive,
	deleteSandbox,
	describeSandbox,
	findSandboxSession,
	forkDetachedDrive,
	forkWorkspaceDrive,
	IDLE_STOP_BACKSTOP_MS,
	keepaliveWindowMs,
	listActiveWorkspaceSandboxes,
	listSandboxSessions,
	promoteSandboxToEnvironment,
	provisionOnDrive,
	provisionSandbox,
	type SandboxClaim,
	SandboxCrashedError,
	SandboxNotReadyError,
	SandboxUnavailableError,
	SESSION_TIMEOUT_MS,
	sandboxExists,
	stopIdleSandbox,
	stopQuiesced,
	stopSandbox,
	stripClaudeSettingsCredentials,
	topUpSandboxSession,
	WAKE_READY_DEADLINE_MS,
	waitForDriveDetached,
	wakeSandbox,
} from "./vercel";

type ListOptions = NonNullable<Parameters<typeof Sandbox.list>[0]>;

const NOW = Date.now();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const sandboxes = [
	{
		name: "environment",
		status: "running",
		createdAt: NOW,
		updatedAt: NOW,
		statusUpdatedAt: NOW,
		tags: { kind: "environment" },
	},
	{
		name: "untagged",
		status: "running",
		createdAt: NOW - HOUR,
		updatedAt: NOW - HOUR,
		statusUpdatedAt: NOW - HOUR,
	},
	{
		name: "recently-stopped",
		status: "stopped",
		createdAt: NOW - DAY,
		updatedAt: NOW - DAY,
		statusUpdatedAt: NOW - 2 * HOUR,
		tags: { kind: "workspace" },
	},
	{
		name: "dormant",
		status: "stopped",
		createdAt: NOW - 3 * DAY,
		updatedAt: NOW - 3 * DAY,
		statusUpdatedAt: NOW - 2 * DAY,
		tags: { kind: "workspace" },
	},
	{
		name: "resumed-workspace",
		status: "running",
		createdAt: NOW - 7 * DAY,
		updatedAt: NOW - 7 * DAY,
		statusUpdatedAt: NOW - 3 * HOUR,
		expiresAt: NOW + HOUR,
		currentSessionId: "session_resumed",
		tags: { kind: "workspace" },
	},
];
let listOptions: ListOptions | undefined;

stub(Sandbox, {
	list: async (options: ListOptions) => {
		listOptions = options;
		const ordered = options.tags
			? sandboxes
					.filter((sandbox) => sandbox.tags?.kind === "workspace")
					.sort((a, b) => b.createdAt - a.createdAt)
			: [...sandboxes].sort((a, b) => b.statusUpdatedAt - a.statusUpdatedAt);
		return (async function* () {
			yield* ordered;
		})();
	},
});

describe("findSandboxSession", () => {
	stub(Sandbox, {
		get: async () => ({
			listSessions: async () =>
				(async function* () {
					for (let index = 0; index <= 20; index += 1) {
						yield {
							id: `session_${index}`,
							memory: 16_384,
							vcpus: 8,
							status: "stopped",
							startedAt: NOW - HOUR,
							stoppedAt: NOW,
							updatedAt: NOW,
							networkTransfer: { ingress: 4_096, egress: 2_048 },
						};
					}
				})(),
		}),
	});

	test("settlement finds a recorded session beyond the first page", async () => {
		expect(await findSandboxSession("workspace", "session_20")).toEqual({
			session: {
				id: "session_20",
				memoryMb: 16_384,
				vcpus: 8,
				startedAt: NOW - HOUR,
				endedAt: NOW,
				activeCpuMs: null,
				egressBytes: 2_048,
				crashed: false,
				timedOut: false,
				hitSessionCap: false,
				stopping: false,
			},
		});
	});
});

describe("a session Vercel aborted", () => {
	stub(Sandbox, {
		get: async () => ({
			listSessions: async () =>
				(async function* () {
					yield {
						id: "session_1",
						memory: 8192,
						vcpus: 4,
						status: "aborted",
						startedAt: NOW - HOUR,
						abortedAt: NOW,
						updatedAt: NOW,
					};
				})(),
		}),
	});

	test("is a crash", async () => {
		const found = await findSandboxSession("workspace", "session_1");
		expect(found?.session?.crashed).toBe(true);
	});
});

describe("a session Vercel ended at its timeout", () => {
	let timeout = 0;
	stub(Sandbox, {
		get: async () => ({
			listSessions: async () =>
				(async function* () {
					yield {
						id: "session_1",
						memory: 8192,
						vcpus: 4,
						timeout,
						status: "stopped",
						stopReason: "timeout",
						startedAt: NOW - timeout,
						stoppedAt: NOW,
						updatedAt: NOW,
					};
				})(),
		}),
	});

	test("is capped when the last extension it asked for was refused at 24h, not when it went idle", async () => {
		timeout = 86_112_645;
		const capped = await findSandboxSession("workspace", "session_1");
		expect(capped?.session?.hitSessionCap).toBe(true);
		timeout = 78_380_110;
		const idle = await findSandboxSession("workspace", "session_1");
		expect(idle?.session?.hitSessionCap).toBe(false);
	});
});

describe("listSandboxSessions", () => {
	const raw = (id: string, startedAt: number, stoppedAt?: number) => ({
		id,
		memory: 8192,
		vcpus: 4,
		status: stoppedAt === undefined ? "running" : "stopped",
		startedAt,
		...(stoppedAt === undefined ? {} : { stoppedAt }),
		updatedAt: stoppedAt ?? startedAt,
	});
	let read = 0;
	stub(Sandbox, {
		get: async () => ({
			listSessions: async () =>
				(async function* () {
					for (const session of [
						raw("live", NOW - 10 * 60_000),
						raw("recent", NOW - 50 * 60_000, NOW - 20 * 60_000),
						raw("old", NOW - 3 * HOUR, NOW - 2 * HOUR),
						raw("older", NOW - 5 * HOUR, NOW - 4 * HOUR),
					]) {
						read += 1;
						yield session;
					}
				})(),
		}),
	});

	test("lists the live session and those ended since, and reads no further back", async () => {
		const sessions = await listSandboxSessions("ws-box", NOW - HOUR);
		expect(sessions?.map((session) => session.id)).toEqual(["live", "recent"]);
		expect(read).toBe(3);
	});
});

/**
 * A box the way the SDK presents it: the handle keeps the status it was read
 * with, a session call on a stopped session fails, and a handle call resumes
 * it first, which `resumes` records.
 */
function fakeBox(read: "running" | "stopped") {
	const box: {
		live: typeof read;
		snapshotId: string | undefined;
		resumes: string[];
	} = { live: read, snapshotId: "snap_stop_0", resumes: [] };
	const stoppedError = () => new APIError(new Response(null, { status: 410 }));
	const session = {
		sessionId: "sess_A",
		vcpus: 4,
		timeout: HOUR,
		update: async () => {
			if (box.live !== "running") throw stoppedError();
		},
		writeFiles: async () => {
			if (box.live !== "running") throw stoppedError();
		},
		extendTimeout: async () => {
			if (box.live !== "running") throw stoppedError();
		},
		snapshot: async () => {
			if (box.live !== "running") throw stoppedError();
			box.live = "stopped";
			return { snapshotId: "snap_now" };
		},
	};
	const resumingCall = (method: string) => async () => {
		if (box.live !== "running") {
			box.resumes.push(method);
			box.live = "running";
		}
		return method === "snapshot" ? session.snapshot() : undefined;
	};
	const handle = () => ({
		name: "ws-box",
		status: box.live,
		region: "iad1",
		vcpus: 4,
		currentSnapshotId: box.snapshotId,
		expiresAt: new Date(NOW + HOUR / 2),
		domain: () => "https://box.test",
		currentSession: () => session,
		update: async (params: { networkPolicy?: unknown }) => {
			if (params.networkPolicy && handleStatus === "running") {
				await session.update();
			}
		},
		delete: async () => {},
		listSessions: async () => (async function* () {})(),
		snapshot: resumingCall("snapshot"),
		runCommand: resumingCall("runCommand"),
		writeFiles: resumingCall("writeFiles"),
		extendTimeout: resumingCall("extendTimeout"),
	});
	let handleStatus: string = read;
	const stopNow = () => {
		box.live = "stopped";
		box.snapshotId = "snap_stop_1";
	};
	return {
		box,
		stopNow,
		get: async () => {
			const read = handle();
			handleStatus = read.status;
			return read;
		},
	};
}

/** The idle timeout ends the session after the first read, before any call. */
function stopsAfterRead(fake: ReturnType<typeof fakeBox>) {
	const read = fake.get;
	let reads = 0;
	fake.get = async () => {
		const handle = await read();
		if (++reads === 1) fake.stopNow();
		return handle;
	};
	return fake;
}

describe("a caller that is not a wake leaves a stopped box stopped", () => {
	let fake = fakeBox("stopped");
	stub(Sandbox, { get: async () => fake.get() });

	test("reads, stops, deletes, session lists, claim and top-up", async () => {
		fake = fakeBox("stopped");
		await describeSandbox("ws-box");
		await sandboxExists("ws-box");
		await stopSandbox("ws-box");
		await listSandboxSessions("ws-box", NOW - HOUR);
		await findSandboxSession("ws-box", null);
		expect(
			await applyClaimInPlace({
				providerSandboxId: "ws-box",
				claim: {
					networkPolicy: {},
					managedEnv: {},
					hostSecret: "s",
				},
			}),
		).toBe("not-running");
		expect(await topUpSandboxSession("ws-box")).toBeNull();
		await deleteSandbox("ws-box");
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });
	});

	test("claim and top-up find the box stopped since they read it running", async () => {
		fake = stopsAfterRead(fakeBox("running"));
		expect(
			await applyClaimInPlace({
				providerSandboxId: "ws-box",
				claim: {
					networkPolicy: {},
					managedEnv: {},
					hostSecret: "s",
				},
			}),
		).toBe("not-running");
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });

		fake = stopsAfterRead(fakeBox("running"));
		expect(await topUpSandboxSession("ws-box", HOUR)).toBeNull();
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });
	});

	test("a box that stops between the policy and its files is left stopped", async () => {
		fake = fakeBox("running");
		const session = (await fake.get()).currentSession();
		const update = session.update;
		session.update = async () => {
			await update();
			fake.stopNow();
		};
		expect(
			await applyClaimInPlace({
				providerSandboxId: "ws-box",
				claim: {
					networkPolicy: {},
					files: [{ path: "/a", content: "" }],
					managedEnv: {},
					hostSecret: "s",
				},
			}),
		).toBe("not-running");
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });
	});
});

describe("a claim apply that a session call refuses", () => {
	let fake = fakeBox("running");
	stub(Sandbox, { get: async () => fake.get() });
	const apply = () =>
		applyClaimInPlace({
			providerSandboxId: "ws-box",
			claim: {
				networkPolicy: {},
				files: [{ path: "/a", content: "" }],
				managedEnv: {},
				hostSecret: "s",
			},
		});

	test("is not-running when the session stopped, though the box still reads running", async () => {
		fake = fakeBox("running");
		(await fake.get()).currentSession().writeFiles = async () => {
			throw new APIError(new Response(null, { status: 410 }));
		};
		expect(await apply()).toBe("not-running");
	});

	test("throws any other failure on a running box", async () => {
		fake = fakeBox("running");
		(await fake.get()).currentSession().writeFiles = async () => {
			throw new APIError(new Response(null, { status: 500 }));
		};
		await expect(apply()).rejects.toBeInstanceOf(APIError);
	});
});

describe("a delete of a running box", () => {
	const calls: string[] = [];
	let status = "running";
	let stopEnds = true;
	let now = 0;
	let statusUpdatedAt = 0;
	const clock = {
		now: () => now,
		sleep: async (ms: number) => {
			now += ms;
		},
	};
	stub(Sandbox, {
		get: async () => {
			const read = status;
			if (status === "stopping" && stopEnds) status = "stopped";
			calls.push(`read ${read}`);
			return {
				status: read,
				statusUpdatedAt: new Date(statusUpdatedAt),
				currentSession: () => ({ sessionId: "sess_A" }),
				stop: async () => {
					calls.push("stop");
					status = "stopping";
				},
				delete: async () => {
					calls.push("delete");
				},
			};
		},
	});
	beforeEach(() => {
		calls.length = 0;
		status = "running";
		now = 0;
		statusUpdatedAt = 0;
	});

	test("stops it and deletes it only once its session has ended", async () => {
		stopEnds = true;
		await deleteSandbox("ws-box", { madeByCaller: true }, clock);
		expect(calls).toEqual([
			"read running",
			"stop",
			"read stopping",
			"read stopped",
			"delete",
		]);
	});

	test("leaves a box whose session ended within keepEndedWithinMs, so its session stays readable", async () => {
		status = "stopped";
		now = 25 * 60_000;
		statusUpdatedAt = 20 * 60_000;
		const keep = { madeByCaller: true, keepEndedWithinMs: 20 * 60_000 };
		expect(await deleteSandbox("ws-box", keep, clock)).toBe(false);
		statusUpdatedAt = 0;
		expect(await deleteSandbox("ws-box", keep, clock)).toBe(true);
		expect(calls.filter((call) => call === "delete")).toHaveLength(1);
	});

	test("throws and leaves it when the session is still stopping at the deadline", async () => {
		stopEnds = false;
		await expect(
			deleteSandbox("ws-box", { madeByCaller: true }, clock),
		).rejects.toThrow("ws-box did not stop");
		expect(calls).toContain("stop");
		expect(calls).not.toContain("delete");
	});
});

describe("only production deletes, except a box the caller made", () => {
	const deleted: string[] = [];
	stub(Drive, {
		get: async () => {
			throw new Error("reached Vercel");
		},
	});
	stub(Sandbox, {
		get: async ({ name }: { name: string }) => ({
			status: "stopped",
			delete: async () => {
				deleted.push(name);
			},
		}),
	});
	const inEnv = async <T>(vercelEnv: string, run: () => Promise<T>) => {
		const before = process.env.VERCEL_ENV;
		process.env.VERCEL_ENV = vercelEnv;
		try {
			return await run();
		} finally {
			process.env.VERCEL_ENV = before;
		}
	};

	test("outside production a box or drive delete reaches nothing", async () => {
		deleted.length = 0;
		expect(await inEnv("preview", () => deleteSandbox("ws-box"))).toBe(false);
		await inEnv("preview", () => deleteDrive("drive-ws-box"));
		expect(deleted).toEqual([]);
	});

	test("outside production a box the caller made is deleted", async () => {
		deleted.length = 0;
		await inEnv("preview", () =>
			deleteSandbox("ws-real-check", { madeByCaller: true }),
		);
		expect(deleted).toEqual(["ws-real-check"]);
	});

	test("production deletes a box it did not make", async () => {
		deleted.length = 0;
		expect(await inEnv("production", () => deleteSandbox("ws-box"))).toBe(true);
		expect(deleted).toEqual(["ws-box"]);
	});
});

const identity = {
	SUPERSET_SANDBOX_CONTRACT: "1",
	SUPERSET_API_URL: "https://api.test",
	SUPERSET_SANDBOX_WORKSPACE_ID: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
	SUPERSET_SANDBOX_ORGANIZATION_ID: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
	SUPERSET_SANDBOX_REPOSITORIES: "[]",
	SUPERSET_SANDBOX_IMAGE_TAG: "image",
	SUPERSET_SANDBOX_PROVIDER: "vercel",
	HOST_SERVICE_SAZABI_SENTRY_DSN: LEGACY_SAZABI_SENTRY_DSN,
	HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.intake.sazabi.invalid",
	SUPERSET_BUNDLE_SHA: "a".repeat(64),
};

describe("provisionSandbox", () => {
	let booted: string[] | null = null;
	let created:
		| {
				snapshotExpiration?: number;
				persistent?: boolean;
				mounts?: Record<string, unknown>;
		  }
		| undefined;
	const drives: unknown[] = [];
	let forks = 0;
	stub(Sandbox, {
		get: async ({ name }: { name: string }) => {
			if (name !== "ws-forked") {
				throw new APIError(new Response(null, { status: 404 }));
			}
			return {
				writeFiles: async () => {},
				runCommand: async () => {},
				domain: () => "https://box.test",
				currentSession: () => ({ sessionId: "sess_1" }),
			};
		},
		fork: async () => {
			forks += 1;
		},
		create: async (params: { snapshotExpiration?: number }) => {
			created = params;
			const steps = booted;
			if (!steps) throw new Error("created");
			return {
				writeFiles: async (files: { path: string }[]) => {
					steps.push(`write ${files.map((file) => file.path).join(" ")}`);
				},
				runCommand: async () => {
					steps.push("boot");
				},
				domain: () => "https://box.test",
				currentSession: () => ({ sessionId: "sess_1" }),
			};
		},
	});
	stub(Drive, {
		get: async () => ({}),
		getOrCreate: async (params: { name: string; region: string }) => {
			drives.push({ name: params.name, region: params.region });
			return {};
		},
	});

	test("a workspace box's snapshots never expire on Vercel's clock", async () => {
		const provision = provisionSandbox({
			name: "ws-new",
			environment: { sourceKind: "image", sourceRef: "img", region: "iad1" },
			claim: {
				identity: { SUPERSET_BUNDLE_SHA: "a".repeat(64) },
				hostSecret: "secret",
				networkPolicy: "allow-all",
				vcpus: 2,
			} as unknown as SandboxClaim,
		});
		await expect(provision).rejects.toThrow("created");
		expect(created?.snapshotExpiration).toBe(0);
	});

	test("a claim with a drive mounts it read-write on a box that keeps nothing, and never makes the drive", async () => {
		const provision = provisionSandbox({
			name: "ws-new",
			environment: { sourceKind: "image", sourceRef: "img", region: "sfo1" },
			claim: {
				identity: { SUPERSET_BUNDLE_SHA: "a".repeat(64) },
				hostSecret: "secret",
				networkPolicy: "allow-all",
				vcpus: 2,
				workspaceDrive: "drive-ws-new",
			} as unknown as SandboxClaim,
		});
		await expect(provision).rejects.toThrow("created");
		expect(drives).toEqual([]);
		expect(created?.persistent).toBe(false);
		expect(created?.mounts?.["/mnt/superset-drive"]).toEqual({
			drive: "drive-ws-new",
			mode: "read-write",
		});
	});

	test("a new box gets its identity and the claim's files in one write, then boots", async () => {
		booted = [];
		await provisionSandbox({
			name: "ws-new",
			environment: { sourceKind: "image", sourceRef: "img", region: "sfo1" },
			claim: {
				identity,
				hostSecret: "secret",
				networkPolicy: "allow-all",
				vcpus: 2,
				files: [{ path: "/etc/superset/environment.toml", content: "" }],
			} as unknown as SandboxClaim,
		});
		expect(booted).toEqual([
			"write /etc/superset/sandbox.conf /etc/superset/environment.toml",
			"boot",
		]);
		booted = null;
	});

	test("a re-delivered provision of a fork environment finds its box before it forks", async () => {
		await provisionSandbox({
			name: "ws-forked",
			environment: { sourceKind: "fork", sourceRef: "golden", region: "sfo1" },
			claim: {
				identity,
				hostSecret: "secret",
				networkPolicy: "allow-all",
				vcpus: 2,
			} as unknown as SandboxClaim,
		});
		expect(forks).toBe(0);
	});
});

describe("waitForDriveDetached", () => {
	let attachedFor = 0;
	let gone = false;
	stub(Drive, {
		get: async () => {
			if (gone) throw new APIError(new Response(null, { status: 404 }));
			return { currentSandboxName: attachedFor-- > 0 ? "ws-box" : undefined };
		},
	});

	test("waits while the earlier session holds the drive, also the 40 s a stop of a frozen box holds it, gives up at the deadline, and takes a missing drive as detached", async () => {
		let now = 0;
		const clock = {
			now: () => now,
			sleep: async (ms: number) => {
				now += ms;
			},
		};
		attachedFor = 2;
		expect(await waitForDriveDetached("drive-ws-box", clock)).toBe(true);
		expect(now).toBe(400);
		now = 0;
		attachedFor = 40_000 / 200;
		expect(await waitForDriveDetached("drive-ws-box", clock)).toBe(true);
		expect(now).toBe(40_000);
		attachedFor = Number.POSITIVE_INFINITY;
		expect(await waitForDriveDetached("drive-ws-box", clock)).toBe(false);
		gone = true;
		expect(await waitForDriveDetached("drive-ws-box", clock)).toBe(true);
	});
});

describe("forkWorkspaceDrive", () => {
	const forked: string[] = [];
	stub(Drive, {
		get: async ({ name }: { name: string }) => ({
			fork: async ({ name: into }: { name: string }) => {
				if (forked.includes(`${name}->${into}`)) {
					throw new APIError(new Response(null, { status: 409 }));
				}
				forked.push(`${name}->${into}`);
			},
		}),
		getOrCreate: async ({ name, region }: { name: string; region: string }) => {
			forked.push(`empty->${name} in ${region}`);
		},
	});

	test("a drive is a fork of the template, or empty in the environment's region when there is none; a re-delivered fork keeps the drive it made", async () => {
		await forkWorkspaceDrive("tpl-1", "drive-ws", "sfo1");
		await forkWorkspaceDrive("tpl-1", "drive-ws", "sfo1");
		await forkWorkspaceDrive(null, "drive-ws", "sfo1");
		expect(forked).toEqual(["tpl-1->drive-ws", "empty->drive-ws in sfo1"]);
	});
});

describe("provisionOnDrive", () => {
	/** The drive's holder at each read; the last one stays. */
	let holders: (string | undefined)[] = [];
	let nameTaken = false;
	let beingMade = false;
	let visible = false;
	const calls: string[] = [];
	stub(Drive, {
		get: async ({ name }: { name: string }) => {
			if (name !== "drive-ws") return {};
			const holder = holders.length > 1 ? holders.shift() : holders[0];
			calls.push(`drive held by ${holder ?? "none"}`);
			return { currentSandboxName: holder };
		},
	});
	stub(Sandbox, {
		get: async ({ name }: { name: string }) => {
			if (name === "ws-new" && !visible) {
				throw new APIError(new Response(null, { status: 404 }));
			}
			return {
				status: "running",
				currentSession: () => ({ sessionId: "sess_old" }),
				writeFiles: async () => {
					throw new Error("found its own box");
				},
			};
		},
		create: async () => {
			calls.push("create ws-new");
			if (visible) throw new APIError(new Response(null, { status: 400 }));
			if (nameTaken) {
				beingMade = true;
				throw new APIError(new Response(null, { status: 409 }));
			}
			throw new Error("created");
		},
	});
	const spans: string[] = [];
	stub(Sentry, {
		startSpan: (options: { name: string }, run: (span: unknown) => unknown) => {
			spans.push(options.name);
			return run({ setAttribute: () => {}, setAttributes: () => {} });
		},
	});
	let now = 0;
	const clock = {
		now: () => now,
		sleep: async (ms: number) => {
			now += ms;
			visible ||= beingMade;
		},
	};
	const args = {
		name: "ws-new",
		environment: {
			sourceKind: "image" as const,
			sourceRef: "img",
			region: "sfo1",
		},
		claim: {
			identity,
			networkPolicy: "allow-all",
			vcpus: 2,
			workspaceDrive: "drive-ws",
		} as unknown as SandboxClaim & { workspaceDrive: string },
		clock,
	};

	test("waits while the old box lets the drive go, then makes the new box", async () => {
		calls.length = 0;
		holders = ["ws-old", undefined];
		await expect(provisionOnDrive(args)).rejects.toThrow("created");
		expect(calls).toEqual([
			"drive held by ws-old",
			"drive held by none",
			"create ws-new",
		]);
		expect(spans[0]).toBe("wait for drive");
	});

	test("a retry whose own box holds the drive finds that box by name", async () => {
		calls.length = 0;
		holders = ["ws-new"];
		visible = true;
		await expect(provisionOnDrive(args)).rejects.toThrow("found its own box");
		visible = false;
		expect(calls).toEqual(["drive held by ws-new", "create ws-new"]);
	});

	test("a drive another box keeps past the wait is never created on, and the error names that box", async () => {
		calls.length = 0;
		holders = ["ws-other"];
		await expect(provisionOnDrive(args)).rejects.toMatchObject({
			cause: "drive-ws is still attached to ws-other (running)",
		});
		expect(calls).not.toContain("create ws-new");
	});

	test("a drive another wake's create attaches under this name while the old box lets go is not waited out", async () => {
		calls.length = 0;
		now = 0;
		holders = ["ws-old", "ws-new"];
		nameTaken = true;
		await expect(provisionOnDrive(args)).rejects.toThrow("found its own box");
		nameTaken = false;
		beingMade = false;
		visible = false;
		expect(calls).toEqual([
			"drive held by ws-old",
			"drive held by ws-new",
			"create ws-new",
			"drive held by ws-new",
			"create ws-new",
		]);
		expect(now).toBe(400);
	});
});

test("a drive fork loses the identity a golden loses, at its drive path, and its owner", () => {
	expect(DRIVE_INHERITED_IDENTITY).toEqual([
		"/mnt/superset-drive/state/host.db",
		"/mnt/superset-drive/state/host.db-wal",
		"/mnt/superset-drive/state/host.db-shm",
		"/mnt/superset-drive/state/checkouts",
		"/mnt/superset-drive/state/agent-launched",
		"/mnt/superset-drive/state/db-branch",
		"/mnt/superset-drive/home/.paradev/host",
		"/mnt/superset-drive/home/.superset/host",
		"/mnt/superset-drive/home/.gitconfig",
		"/mnt/superset-drive/workspace/.env",
		"/mnt/superset-drive/home/.codex/auth.json",
		"/mnt/superset-drive/home/.claude/.credentials.json",
		"/mnt/superset-drive/home/.claude/projects",
		"/mnt/superset-drive/home/.claude/sessions",
		"/mnt/superset-drive/home/.claude/session-env",
		"/mnt/superset-drive/home/.claude/file-history",
		"/mnt/superset-drive/home/.claude/shell-snapshots",
		"/mnt/superset-drive/home/.claude/todos",
		"/mnt/superset-drive/home/.claude/paste-cache",
		"/mnt/superset-drive/home/.claude/tasks",
		"/mnt/superset-drive/home/.claude/plans",
		"/mnt/superset-drive/home/.claude/transcripts",
		"/mnt/superset-drive/home/.claude/backups",
		"/mnt/superset-drive/home/.claude/history.jsonl",
		"/mnt/superset-drive/home/.claude.json",
		"/mnt/superset-drive/state/home-seeded",
		"/mnt/superset-drive/home/.codex/sessions",
		"/mnt/superset-drive/home/.codex/history.jsonl",
		"/mnt/superset-drive/home/.local/share/opencode",
		"/mnt/superset-drive/home/.pi/agent/sessions",
		"/mnt/superset-drive/home/.zsh_history",
		"/mnt/superset-drive/home/.bash_history",
		"/mnt/superset-drive/owner",
	]);
});

describe("stripClaudeSettingsCredentials", () => {
	const strip = (settings: string | null): string | null => {
		const home = mkdtempSync(join(tmpdir(), "claude-settings-"));
		const file = join(home, ".claude", "settings.json");
		if (settings !== null) {
			mkdirSync(join(home, ".claude"));
			writeFileSync(file, settings);
		}
		execFileSync("sh", ["-c", stripClaudeSettingsCredentials(home)]);
		const left = existsSync(file) ? readFileSync(file, "utf8") : null;
		rmSync(home, { recursive: true, force: true });
		return left;
	};

	test("drops credential keys from env and keeps the rest", () => {
		const left = strip(
			JSON.stringify({
				env: {
					ANTHROPIC_API_KEY: "k",
					ANTHROPIC_AUTH_TOKEN: "t",
					CLAUDE_CODE_OAUTH_TOKEN: "o",
					FOO: "1",
				},
				hooks: { Stop: [] },
			}),
		);
		expect(JSON.parse(left ?? "null")).toEqual({
			env: { FOO: "1" },
			hooks: { Stop: [] },
		});
	});

	test("leaves a file without env as it was", () => {
		expect(
			JSON.parse(strip(JSON.stringify({ model: "opus" })) ?? "null"),
		).toEqual({ model: "opus" });
	});

	test("removes a file it cannot parse", () => {
		expect(strip("{ not json")).toBeNull();
	});

	test("does nothing when there is no file", () => {
		expect(strip(null)).toBeNull();
	});
});

describe("forkDetachedDrive", () => {
	const deleted: string[] = [];
	let forked = false;
	let held = false;
	beforeEach(() => {
		forked = false;
		held = false;
		deleted.length = 0;
	});
	stub(Drive, {
		get: async ({ name }: { name: string }) => ({
			region: "sfo1",
			currentSandboxName:
				name === "drive-ws" && (forked || held) ? "woken-box" : undefined,
			fork: async () => {
				forked = true;
			},
			delete: async () => {
				deleted.push(name);
			},
		}),
	});

	test("a box that took the drive during the fork makes the fork void: it is deleted and nothing is returned", async () => {
		expect(await forkDetachedDrive("drive-ws", () => "tpl-1")).toBeNull();
		expect(deleted).toEqual(["tpl-1"]);
	});

	test("a box that took the drive before the fork makes the save void too, with nothing forked", async () => {
		held = true;
		let now = 0;
		const clock = {
			now: () => now,
			sleep: async (ms: number) => {
				now += ms;
			},
		};
		expect(
			await forkDetachedDrive("drive-ws", () => "tpl-2", clock),
		).toBeNull();
		expect(forked).toBe(false);
		expect(deleted).toEqual([]);
	});
});

describe("promoteSandboxToEnvironment", () => {
	let fake = fakeBox("running");
	let sourceSnapshot: string | undefined;
	let createTags: unknown;
	const golden = {
		currentSnapshotId: "snap_golden_0",
		runCommand: async () => {},
		stop: async () => {},
	};
	stub(Sandbox, {
		get: async ({ name }: { name: string }) =>
			name === "ws-box"
				? fake.get()
				: { status: "stopped", currentSnapshotId: "snap_golden_1" },
		create: async (params: {
			tags: unknown;
			source: { snapshotId: string };
		}) => {
			createTags = params.tags;
			sourceSnapshot = params.source.snapshotId;
			return golden;
		},
	});
	const promote = () =>
		promoteSandboxToEnvironment({
			sourceSandbox: "ws-box",
			goldenName: "env-1",
			organizationId: "org_1",
			environmentId: "env_1",
		});

	test("snapshots a running source through its session and leaves its restart to the caller", async () => {
		fake = fakeBox("running");
		expect(await promote()).toEqual({
			goldenName: "env-1",
			region: "iad1",
			stopped: { sessionId: "sess_A" },
		});
		expect(sourceSnapshot).toBe("snap_now");
		expect(createTags).toEqual({
			kind: "environment",
			org: "org_1",
			environment: "env_1",
		});
		expect(fake.box.resumes).toEqual([]);
	});

	test("builds from a stopped source's last stop without resuming it", async () => {
		fake = fakeBox("stopped");
		expect((await promote()).stopped).toBeNull();
		expect(sourceSnapshot).toBe("snap_stop_0");
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });
	});

	test("a stopped source with no snapshot to build from fails at once", async () => {
		fake = fakeBox("stopped");
		fake.box.snapshotId = undefined;
		sourceSnapshot = undefined;
		await expect(promote()).rejects.toBeInstanceOf(SandboxUnavailableError);
		expect(sourceSnapshot).toBeUndefined();
		expect(fake.box.resumes).toEqual([]);
	});

	test("a source that stops before its snapshot is built from that stop's snapshot", async () => {
		fake = stopsAfterRead(fakeBox("running"));
		await promote();
		expect(sourceSnapshot).toBe("snap_stop_1");
		expect(fake.box).toMatchObject({ live: "stopped", resumes: [] });
	});
});

describe("wakeSandbox", () => {
	let running: boolean;
	let onResume: (sandbox: unknown) => Promise<void>;
	const calls: string[] = [];
	const box = {
		get status() {
			return running ? "running" : "stopped";
		},
		expiresAt: new Date(NOW + 60_000),
		vcpus: 4,
		domain: () => "https://box.test",
		currentSession: () => ({ vcpus: 8, sessionId: "sess_new" }),
		update: async () => {
			calls.push("update");
		},
		writeFiles: async () => {
			calls.push("writeFiles");
		},
		// The SDK's withResume: a call on a stopped session resumes it, then retries.
		extendTimeout: async () => {
			calls.push("extendTimeout");
			await onResume(box);
		},
		runCommand: async () => {
			calls.push("runCommand");
			await onResume(box);
			throw new Error("stop before settle");
		},
	};
	stub(Sandbox, {
		get: async (params: { onResume: typeof onResume }) => {
			onResume = params.onResume;
			return box;
		},
	});
	stub(globalThis, { fetch: async () => new Response("{}") });
	stub(Drive, { get: async () => ({}) });
	const identity = {
		SUPERSET_SANDBOX_CONTRACT: "1",
		SUPERSET_API_URL: "https://api.test",
		SUPERSET_SANDBOX_WORKSPACE_ID: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
		SUPERSET_SANDBOX_ORGANIZATION_ID: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
		SUPERSET_SANDBOX_REPOSITORIES: "[]",
		SUPERSET_SANDBOX_IMAGE_TAG: "image",
		SUPERSET_SANDBOX_PROVIDER: "vercel",
		HOST_SERVICE_SAZABI_SENTRY_DSN: LEGACY_SAZABI_SENTRY_DSN,
		HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.intake.sazabi.invalid",
		SUPERSET_BUNDLE_SHA: "a".repeat(64),
	};
	type Resumed = Parameters<
		NonNullable<Parameters<typeof wakeSandbox>[0]["beforeResume"]>
	>[0];
	async function wake(): Promise<Resumed[]> {
		const authorized: Resumed[] = [];
		await wakeSandbox({
			providerSandboxId: "ws-box",
			claim: { vcpus: 4, identity, networkPolicy: {} } as never,
			beforeResume: async (resumed) => {
				authorized.push(resumed);
				if (running) throw new Error("stop before settle");
			},
		}).catch((error: Error) => {
			if (error.message !== "stop before settle") throw error;
		});
		return authorized;
	}

	test("a box read running that a call resumed runs beforeResume for the new session", async () => {
		running = true;
		expect(await wake()).toEqual([
			{
				memoryMb: 16_384,
				vcpus: 8,
				resumedSession: { sessionId: "sess_new", expiresAt: box.expiresAt },
			},
		]);
	});

	test("a box read running gets the current agent tools drive before a call can resume it", async () => {
		running = true;
		calls.length = 0;
		const patches: Array<{ mounts?: Record<string, unknown> }> = [];
		const update = box.update;
		box.update = async (patch?: { mounts?: Record<string, unknown> }) => {
			patches.push(patch ?? {});
			calls.push("update");
		};
		try {
			await wake();
		} finally {
			box.update = update;
		}
		expect(calls.slice(0, 2)).toEqual(["update", "extendTimeout"]);
		expect(patches[0]?.mounts?.["/opt/agents"]).toBeDefined();
	});

	test("a box read stopped runs beforeResume once, before its own resume", async () => {
		running = false;
		expect(await wake()).toEqual([{ memoryMb: 8192, vcpus: 4 }]);
	});

	test("a refused session extension is reported once and the wake goes on", async () => {
		running = true;
		calls.length = 0;
		const refusal = new Error("extension refused");
		const extend = box.extendTimeout;
		box.extendTimeout = async () => {
			throw refusal;
		};
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			await wake();
			const reports = warn.mock.calls.filter(([message]) =>
				String(message).includes("session extension failed"),
			);
			expect(reports).toEqual([
				[
					`[sandbox] session extension failed for workspace ${identity.SUPERSET_SANDBOX_WORKSPACE_ID} (ws-box)`,
					refusal,
				],
			]);
			expect(calls).toContain("update");
		} finally {
			warn.mockRestore();
			box.extendTimeout = extend;
		}
	});

	test("a wake only for a running box leaves a box that stopped since the caller looked", async () => {
		running = false;
		calls.length = 0;
		const woken = await wakeSandbox({
			providerSandboxId: "ws-box",
			claim: { vcpus: 4, identity, networkPolicy: {} } as never,
			onlyIfRunning: true,
			beforeResume: async () => {
				calls.push("beforeResume");
			},
		});
		expect(woken).toBeNull();
		expect(calls).toEqual([]);
	});

	const stoppedUnder = async (
		error: APIError<unknown>,
		onlyIfRunning: boolean,
	) => {
		running = true;
		const edge = globalThis.fetch;
		globalThis.fetch = (async () =>
			new Response("This sandbox isn’t listening", {
				status: 502,
				headers: { "x-vercel-error": "SANDBOX_NOT_LISTENING" },
			})) as unknown as typeof fetch;
		const run = box.runCommand;
		box.runCommand = async () => {
			throw error;
		};
		try {
			return await wakeSandbox({
				providerSandboxId: "ws-box",
				claim: {
					vcpus: 4,
					identity,
					networkPolicy: {},
					workspaceDrive: "drive-ws",
				} as never,
				onlyIfRunning,
			});
		} finally {
			box.runCommand = run;
			globalThis.fetch = edge;
		}
	};
	const nothingToResume = (status: number) =>
		new APIError(new Response(null, { status }), {
			json: {
				error: {
					code: "snapshot_not_found",
					message: "Cannot resume sandbox: no snapshot available.",
				},
			},
		});

	test.each([
		400, 410,
	])("a wake only for a running box leaves a box that stops under it with nothing to resume (%i)", async (status) => {
		expect(await stoppedUnder(nothingToResume(status), true)).toBeNull();
	});

	test("a bare 400 under a wake only for a running box still fails the wake", async () => {
		const bare = new APIError(new Response(null, { status: 400 }));
		await expect(stoppedUnder(bare, true)).rejects.toBe(bare);
	});

	test("nothing to resume fails a wake that may resume", async () => {
		await expect(
			stoppedUnder(nothingToResume(400), false),
		).rejects.toBeInstanceOf(APIError);
	});
});

describe("a running drive-layout box whose host does not answer", () => {
	let commands:
		| "answer"
		| "hang"
		| "500"
		| "fast 500"
		| "fast 502"
		| "slow 504"
		| "429" = "answer";
	let elapsed = 0;
	let edge: "not listening" | "down" = "not listening";
	const calls: string[] = [];
	afterEach(() => {
		edge = "not listening";
	});
	stub(Sandbox, {
		get: async () => ({
			status: "running",
			expiresAt: new Date(Date.now() + 3_600_000),
			domain: () => "https://box.test",
			currentSession: () => ({ vcpus: 4, sessionId: "sess_1" }),
			update: async () => {},
			extendTimeout: async () => {},
			stop: async () => {
				calls.push("stop");
			},
			writeFiles: async () => {
				calls.push("writeFiles");
			},
			runCommand: async (params: { cmd: string }) => {
				calls.push(`run ${params.cmd}`);
				if (commands === "hang" && params.cmd === "true")
					await new Promise(() => {});
				if (commands === "500" || commands === "slow 504") elapsed += 5_000;
				if (commands !== "answer") {
					const status = Number(commands.replace(/fast |slow /, ""));
					throw new APIError(new Response(null, { status }));
				}
				if (params.cmd !== "true") throw new Error("stop after the boot");
			},
		}),
	});
	stub(globalThis, {
		fetch: async () => {
			if (edge === "down") throw new Error("edge down");
			return new Response("This sandbox isn’t listening", {
				status: 502,
				headers: { "x-vercel-error": "SANDBOX_NOT_LISTENING" },
			});
		},
	});
	const wake = (withDrive = true) =>
		wakeSandbox({
			providerSandboxId: "ws-box",
			claim: {
				vcpus: 4,
				identity: {
					SUPERSET_SANDBOX_CONTRACT: "1",
					SUPERSET_API_URL: "https://api.test",
					SUPERSET_SANDBOX_WORKSPACE_ID: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
					SUPERSET_SANDBOX_ORGANIZATION_ID:
						"1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
					SUPERSET_SANDBOX_REPOSITORIES: "[]",
					SUPERSET_SANDBOX_IMAGE_TAG: "image",
					SUPERSET_SANDBOX_PROVIDER: "vercel",
					HOST_SERVICE_SAZABI_SENTRY_DSN: LEGACY_SAZABI_SENTRY_DSN,
					HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.intake.sazabi.invalid",
					SUPERSET_BUNDLE_SHA: "a".repeat(64),
				},
				networkPolicy: {},
				workspaceDrive: withDrive ? "drive-ws" : undefined,
			} as never,
			onlyIfRunning: true,
			clock: {
				now: () => Date.now() + elapsed,
				sleep: () => new Promise((resolve) => setTimeout(resolve, 0)),
			},
		});

	test("one that answers commands is booting: the boot runs again and nothing stops it", async () => {
		commands = "answer";
		calls.length = 0;
		await expect(wake()).rejects.toThrow("stop after the boot");
		expect(calls).toContain("run sudo");
		expect(calls).not.toContain("stop");
	});

	test.each([
		"hang",
		"500",
	] as const)("one whose command fails (%s) has crashed: the wake says so before it writes anything", async (failure) => {
		commands = failure;
		calls.length = 0;
		await expect(wake()).rejects.toBeInstanceOf(SandboxCrashedError);
		expect(calls).toEqual(["run true"]);
	});

	test("while Vercel's edge gives no answer, one that answers commands is booting: the boot runs again", async () => {
		commands = "answer";
		edge = "down";
		calls.length = 0;
		await expect(wake()).rejects.toThrow("stop after the boot");
		expect(calls).toContain("run sudo");
		expect(calls).not.toContain("stop");
	});

	test.each([
		"hang",
		"500",
	] as const)("while Vercel's edge gives no answer, one whose command fails (%s) fails the wake at once: nothing written, nothing stopped", async (failure) => {
		commands = failure;
		edge = "down";
		calls.length = 0;
		await expect(wake()).rejects.toBeInstanceOf(CloudWorkspaceNotStartedError);
		expect(calls).toEqual(["run true"]);
	});

	test("a box without a drive is never probed: its failed boot is not a crash", async () => {
		commands = "500";
		calls.length = 0;
		const error = await wake(false).catch((caught) => caught);
		expect(error).not.toBeInstanceOf(SandboxCrashedError);
		expect(calls).not.toContain("run true");
		expect(calls).not.toContain("stop");
	});

	test.each([
		"fast 500",
		"fast 502",
		"slow 504",
		"429",
	] as const)("a command refused (%s) with anything but a slow 500 is Vercel's, not a crash: the wake fails as it is and stops nothing", async (refusal) => {
		commands = refusal;
		calls.length = 0;
		await expect(wake()).rejects.toBeInstanceOf(APIError);
		expect(calls).toEqual(["run true"]);
	});
});

describe("listActiveWorkspaceSandboxes", () => {
	test("finds older resumed workspaces when tag-filtered lists use creation order", async () => {
		expect(await listActiveWorkspaceSandboxes(NOW - 4 * HOUR)).toEqual([
			{
				name: "recently-stopped",
				expiresAt: null,
				sessionId: null,
				starting: false,
			},
			{
				name: "resumed-workspace",
				expiresAt: new Date(NOW + HOUR),
				sessionId: "session_resumed",
				starting: false,
			},
		]);
		expect(listOptions).toMatchObject({
			sortBy: "statusUpdatedAt",
			sortOrder: "desc",
		});
		expect(listOptions).not.toHaveProperty("tags");
	});
});

describe("topUpSandboxSession", () => {
	let expiresAt: Date;
	let sessionTimeout = SESSION_TIMEOUT_MS;
	const extended: number[] = [];
	stub(Sandbox, {
		get: async () => ({
			status: "running",
			get expiresAt() {
				return expiresAt;
			},
			currentSession: () => ({
				timeout: sessionTimeout,
				extendTimeout: async (ms: number) => {
					extended.push(ms);
				},
			}),
		}),
	});
	beforeAll(() => setSystemTime(new Date(NOW)));
	afterAll(() => setSystemTime());
	beforeEach(() => {
		extended.length = 0;
		sessionTimeout = SESSION_TIMEOUT_MS;
	});

	test("extends a session so its idle stop is a full timeout from now, and Vercel's backstop after it, unless it nearly is", async () => {
		expiresAt = new Date(NOW + SESSION_TIMEOUT_MS / 2 + IDLE_STOP_BACKSTOP_MS);
		await topUpSandboxSession("sbx");
		expect(extended).toEqual([SESSION_TIMEOUT_MS / 2]);

		expiresAt = new Date(
			NOW + SESSION_TIMEOUT_MS + IDLE_STOP_BACKSTOP_MS - 30_000,
		);
		await topUpSandboxSession("sbx");
		expect(extended).toEqual([SESSION_TIMEOUT_MS / 2]);
	});

	test("extends a session near the 24h cap only up to the cap, and not at all at it", async () => {
		const cap = 24 * 60 * 60_000;
		expiresAt = new Date(NOW + IDLE_STOP_BACKSTOP_MS);
		sessionTimeout = cap - 60_000;
		expect(await topUpSandboxSession("sbx")).not.toBeNull();
		expect(extended).toEqual([60_000]);

		sessionTimeout = cap;
		expect(await topUpSandboxSession("sbx")).not.toBeNull();
		expect(extended).toEqual([60_000]);
	});
});

describe("keepaliveWindowMs", () => {
	test("outlives the box's next ping, and never exceeds what a legacy box gets", () => {
		expect(keepaliveWindowMs(5 * 60_000)).toBe(SESSION_TIMEOUT_MS);
		expect(keepaliveWindowMs()).toBe(20 * 60_000);
		expect(keepaliveWindowMs(24 * 60 * 60_000)).toBe(20 * 60_000);
	});
});

describe("wakeSandbox", () => {
	const updates: unknown[] = [];
	const providerTimeout = SESSION_TIMEOUT_MS + IDLE_STOP_BACKSTOP_MS;
	let savedTimeout = providerTimeout;
	let mountRefused = false;
	stub(Sandbox, {
		get: async () => ({
			status: "stopped",
			region: "iad1",
			vcpus: 2,
			timeout: savedTimeout,
			mounts: {},
			domain: () => "https://host.example",
			update: async (patch: { mounts?: unknown }) => {
				updates.push(patch);
				if (patch.mounts && mountRefused) throw new Error("502");
			},
		}),
	});
	const stop = new Error("stop before resume");
	/** Rejects with `stop` once the box would resume. */
	const wakeUntilResume = () => {
		updates.length = 0;
		return wakeSandbox({
			providerSandboxId: "sbx",
			claim: {
				vcpus: 2,
				identity: { SUPERSET_BUNDLE_SHA: "abcdef012345".repeat(5) },
			} as unknown as SandboxClaim,
			beforeResume: () => Promise.reject(stop),
		});
	};

	test("mounts the drive of the box's own region, not its environment's", async () => {
		await expect(wakeUntilResume()).rejects.toBe(stop);
		expect(updates).toEqual([
			{
				mounts: {
					"/opt/agents": {
						drive: "agent-tools-iad1-abcdef012345",
						mode: "snapshot",
					},
				},
			},
		]);
	});

	test("gives a box created with an older timeout the current one before it resumes", async () => {
		savedTimeout = HOUR;
		await expect(wakeUntilResume()).rejects.toBe(stop);
		expect(updates[0]).toEqual({ timeout: providerTimeout });
		savedTimeout = providerTimeout;
	});

	test("a refused mounts update fails the wake as could-not-start before the box resumes", async () => {
		mountRefused = true;
		await expect(wakeUntilResume()).rejects.toBeInstanceOf(
			CloudWorkspaceNotStartedError,
		);
		mountRefused = false;
	});
});

test("a box that did not get ready names the boot phases it reached, with offsets", () => {
	const stamps = [
		{ phase: "boot.start", at: 1_000 },
		{ phase: "host.exec", at: 4_200 },
	];
	expect(new SandboxNotReadyError("ws-box", stamps).message).toBe(
		"host-service in ws-box did not answer in time; the boot reached boot.start +0ms, host.exec +3200ms",
	);
	expect(new SandboxNotReadyError("ws-box", null).message).toEndWith(
		"the boot reached an unreadable boot log",
	);
});

describe("a wake's readiness probes", () => {
	const reports: unknown[] = [];
	stub(Sentry, {
		captureMessage: (message: string, context: unknown) => {
			reports.push([message, context]);
			return "";
		},
	});
	let now = 0;
	let boots = 0;
	stub(Sandbox, {
		get: async () => ({
			status: "running",
			region: "iad1",
			vcpus: 8,
			timeout: SESSION_TIMEOUT_MS,
			expiresAt: new Date(Date.now() + SESSION_TIMEOUT_MS),
			domain: () => "https://slow.example",
			extendTimeout: async () => {},
			update: async () => {},
			writeFiles: async () => {},
			runCommand: async () => {
				boots += 1;
				return { exitCode: 0 };
			},
		}),
	});
	/** Each probe's answer: after this many ms, or 503 at once. */
	let answers: Array<number | 503> = [];
	let lastTimeout = 0;
	const timeout = AbortSignal.timeout.bind(AbortSignal);
	stub(AbortSignal, {
		timeout: (ms: number) => {
			lastTimeout = ms;
			return timeout(ms);
		},
	});
	stub(globalThis, {
		fetch: async () => {
			const answer = answers.length > 1 ? answers.shift() : answers[0];
			if (answer === 503) return new Response("", { status: 503 });
			const waited = Math.min(answer ?? Infinity, lastTimeout);
			now += waited;
			if (waited < (answer ?? Infinity)) throw new Error("probe timed out");
			return new Response("{}");
		},
	});
	const wake = () =>
		wakeSandbox({
			providerSandboxId: "ws-slow",
			claim: {
				vcpus: 8,
				hostSecret: "s",
				managedEnv: {},
				networkPolicy: "allow-all",
				identity: {
					SUPERSET_SANDBOX_CONTRACT: "1",
					SUPERSET_API_URL: "https://api.test",
					SUPERSET_SANDBOX_WORKSPACE_ID: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e",
					SUPERSET_SANDBOX_ORGANIZATION_ID:
						"1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
					SUPERSET_SANDBOX_REPOSITORIES: "[]",
					SUPERSET_SANDBOX_IMAGE_TAG: "image",
					SUPERSET_SANDBOX_PROVIDER: "vercel",
					HOST_SERVICE_SAZABI_SENTRY_DSN: LEGACY_SAZABI_SENTRY_DSN,
					HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.intake.sazabi.invalid",
					SUPERSET_BUNDLE_SHA: "a".repeat(64),
				},
			} as never,
			clock: {
				now: () => now,
				sleep: async (ms: number) => {
					now += ms;
				},
			},
		});
	beforeEach(() => {
		now = 0;
		boots = 0;
		reports.length = 0;
	});

	test("a host that answers a probe after 4 s is ready", async () => {
		answers = [503, 4_000];
		await expect(wake()).resolves.toMatchObject({ rebooted: true });
		expect(reports).toEqual([]);
	});

	test("a running box whose first check answers slowly does not get its boot re-run", async () => {
		answers = [4_000];
		await expect(wake()).resolves.toMatchObject({ rebooted: false });
		expect(boots).toBe(0);
	});

	test("a host that never answers fails at the deadline, reported once", async () => {
		answers = [Infinity];
		await expect(wake()).rejects.toBeInstanceOf(CloudWorkspaceNotStartedError);
		expect(reports).toEqual([
			[
				"cloud workspace wake missed its deadline",
				{
					level: "error",
					tags: {
						"sandbox.box": "ws-slow",
						"sandbox.region": "iad1",
						"sandbox.vcpus": "8",
					},
					extra: { elapsedMs: WAKE_READY_DEADLINE_MS },
				},
			],
		]);
	});
});

describe("a wake's provider calls", () => {
	const spans: string[] = [];
	const attributes: Record<string, unknown> = {};
	stub(Sentry, {
		startSpan: (options: { name: string }, run: () => unknown) => {
			spans.push(options.name);
			return run();
		},
		getActiveSpan: () => ({
			setAttribute: (key: string, value: unknown) => {
				attributes[key] = value;
			},
		}),
	});
	stub(Snapshot, { get: async () => ({ sizeBytes: 6_200_000_000 }) });
	stub(Sandbox, {
		get: async () => ({
			status: "stopped",
			region: "iad1",
			vcpus: 8,
			timeout: 1,
			currentSnapshotId: "snap_1",
			domain: () => "https://box.example",
			update: async () => {},
		}),
	});

	test("are spans up to the resume, and the wake records the snapshot it resumes from", async () => {
		const stop = new Error("stop before resume");
		await expect(
			wakeSandbox({
				providerSandboxId: "ws-box",
				claim: {
					vcpus: 8,
					identity: { SUPERSET_BUNDLE_SHA: "ab".repeat(32) },
				} as unknown as SandboxClaim,
				beforeResume: () => Promise.reject(stop),
			}),
		).rejects.toBe(stop);
		expect(spans).toEqual(["get box", "update timeout", "update mounts"]);
		expect(attributes).toEqual({
			"sandbox.snapshot_id": "snap_1",
			"sandbox.snapshot_bytes": 6_200_000_000,
		});
	});
});

test("in the drive layout a home claim file is written to the drive; other paths and other boxes keep their own", () => {
	const files = [
		{ path: "/home/ubuntu/.codex/auth.json", content: "a" },
		{ path: "/etc/codex/config.toml", content: "b" },
	];
	expect(
		claimFileWrites(files, "drive-ws-box").map((file) => file.path),
	).toEqual([
		"/mnt/superset-drive/home/.codex/auth.json",
		"/etc/codex/config.toml",
	]);
	expect(claimFileWrites(files, undefined)).toEqual(
		files.map((file) => ({ ...file, mode: 0o644 })),
	);
});

describe("every stop we send checkpoints the drive first", () => {
	let steps: string[];
	let commands: unknown[];
	let answer: (signal: AbortSignal) => Promise<{ exitCode: number }>;
	let expiresAt: Date;
	let onFreeze: () => void;
	let rereadFails: boolean;
	const clock = { now: () => NOW, sleep: async () => {} };
	const box = (stopFails = false) =>
		({
			name: "ws-box",
			status: "running",
			get expiresAt() {
				return expiresAt;
			},
			currentSession: () => ({
				sessionId: "sess_A",
				runCommand: async (params: { args: string[]; signal: AbortSignal }) => {
					commands.push(params);
					const mode = params.args[0] ?? "";
					steps.push(mode);
					if (mode === "freeze") onFreeze();
					return answer(params.signal);
				},
			}),
			stop: async () => {
				steps.push("stop");
				if (stopFails) throw new Error("stop refused");
			},
		}) as unknown as Parameters<typeof stopQuiesced>[0];
	stub(Sandbox, {
		get: async () => {
			if (rereadFails) throw new Error("read failed");
			return box();
		},
	});
	stub(console, { warn: () => {} });
	beforeEach(() => {
		rereadFails = false;
		steps = [];
		commands = [];
		answer = async () => ({ exitCode: 0 });
		expiresAt = new Date(NOW + IDLE_STOP_BACKSTOP_MS - 1);
		onFreeze = () => {};
	});

	test("freezes as root, thaws, then stops", async () => {
		await stopQuiesced(box());
		expect(steps).toEqual(["freeze", "thaw", "stop"]);
		expect(commands[0]).toMatchObject({
			cmd: SANDBOX_PATHS.quiesceCommand,
			args: ["freeze"],
			sudo: true,
		});
	});

	test("a stop that fails leaves the box thawed and still fails", async () => {
		await expect(stopQuiesced(box(true))).rejects.toThrow("stop refused");
		expect(steps).toEqual(["freeze", "thaw", "stop"]);
	});

	test("a box whose freeze fails, or does not finish by the deadline, is stopped as it is and gets no thaw", async () => {
		answer = async () => ({ exitCode: 1, stderr: async () => "busy" }) as never;
		await stopQuiesced(box());
		answer = async (signal) => {
			if (signal.aborted) throw signal.reason;
			return new Promise(() => {});
		};
		await stopQuiesced(box(), () => AbortSignal.abort());
		expect(steps).toEqual(["freeze", "stop", "freeze", "stop"]);
	});

	test("the idle stop stops a box past its idle point, and leaves one before it alone", async () => {
		expect(await stopIdleSandbox("ws-box", clock)).toEqual({
			sessionId: "sess_A",
		});
		expiresAt = new Date(NOW + IDLE_STOP_BACKSTOP_MS + 1);
		expect(await stopIdleSandbox("ws-box", clock)).toBeNull();
		expect(steps).toEqual(["freeze", "thaw", "stop"]);
	});

	test("the idle stop keeps running a box extended during the checkpoint", async () => {
		onFreeze = () => {
			expiresAt = new Date(NOW + HOUR);
		};
		expect(await stopIdleSandbox("ws-box", clock)).toBeNull();
		expect(steps).toEqual(["freeze", "thaw"]);
	});

	test("the idle stop fails on a box it cannot read again after the checkpoint", async () => {
		onFreeze = () => {
			rereadFails = true;
		};
		await expect(stopIdleSandbox("ws-box", clock)).rejects.toThrow(
			"read failed",
		);
		expect(steps).toEqual(["freeze", "thaw"]);
	});
});
