import { beforeEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots } from "@superset/db/schema";
import { APIError } from "@vercel/sandbox";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { controlSink } from "../../lib/control-log";
import * as sandbox from "../../lib/sandbox";
import * as burstLimit from "./burst-limit";
import * as jobs from "./jobs";
import * as meter from "./meter";
import * as sandboxExpiry from "./sandbox-expiry";
import * as sandboxSleep from "./sandbox-sleep";
import {
	restartCloudWorkspace,
	wakeAfterStop,
	wakeCloudWorkspace,
	wakeFailureFields,
} from "./wake";

type Row = Parameters<typeof wakeCloudWorkspace>[0];
const ROW = {
	id: "ws_1",
	organizationId: "org_1",
	providerSandboxId: "ws-box",
	sandboxUrl: "https://box.test",
	bootAgentCredentialDigest: "digest",
	workspaceDrive: "drive-ws",
} as Row;
const ACCESS = { caller: "cloudWorkspace.access" } as const;
const noBootUnderWay = {
	select: () => ({
		from: () => ({ where: () => ({ limit: async () => [] }) }),
	}),
};
const realAdmitBurst = burstLimit.admitBurst;

describe("restartCloudWorkspace", () => {
	const recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
	let gone = false;
	stub(sandbox, {
		describeSandbox: async () => {
			return gone ? null : { session: { state: "running" } };
		},
		stopAndSnapshot: async () => ({ sessionId: "session_1" }),
		buildSandboxClaim: async () => {
			throw new Error("wake not under test");
		},
	});
	stub(meter, { queueSettleWorkspace: async () => {} });
	stub(db, noBootUnderWay);
	stub(sandboxSleep, {
		recordSandboxAsleep: async (
			id: string,
			stopped: { sessionId: string | null },
		) => {
			recordedAsleep.push([id, { sessionId: stopped.sessionId }]);
		},
		recordBootEnd: async () => {},
	});

	test("records asleep only for the session it stopped, before the wake", async () => {
		await expect(
			restartCloudWorkspace(
				{
					id: "ws_1",
					providerSandboxId: "ws-box",
				} as Parameters<typeof restartCloudWorkspace>[0],
				"cloudWorkspace.restart",
			),
		).rejects.toThrow("wake not under test");
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "session_1" }]]);
	});

	test("a box that is gone is not stopped: the restart is a wake, which makes it again", async () => {
		recordedAsleep.length = 0;
		gone = true;
		await expect(
			restartCloudWorkspace(
				{
					id: "ws_1",
					providerSandboxId: "ws-box",
				} as Parameters<typeof restartCloudWorkspace>[0],
				"cloudWorkspace.restart",
			),
		).rejects.toThrow("wake not under test");
		gone = false;
		expect(recordedAsleep).toEqual([]);
	});
});

describe("a keepalive wake of a serving box", () => {
	const logged: unknown[] = [];
	stub(controlSink, {
		info: (...args: unknown[]) => logged.push(args),
		warn: (...args: unknown[]) => logged.push(args),
		error: (...args: unknown[]) => logged.push(args),
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { workspaceDrive: "drive-ws" },
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async () => ({
			hostTarget: "https://box.test",
			booted: false,
			rebooted: false,
			answer: { stamps: [] },
			expiresAt: null,
			sessionId: null,
		}),
	});
	stub(sandboxExpiry, { markAwake: async () => "recorded" });
	stub(db, noBootUnderWay);

	test("writes no control record", async () => {
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(logged).toEqual([]);
	});
});

describe("wakeAfterStop", () => {
	const calls: string[] = [];
	const recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { workspaceDrive: "drive-ws" },
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async (args: {
			beforeResume: (box: { memoryMb: number; vcpus: number }) => Promise<void>;
		}) => {
			await args.beforeResume({ memoryMb: 8192, vcpus: 4 });
			return { hostTarget: "https://box.test", answer: { stamps: [] } };
		},
	});
	stub(meter, {
		queueSettleWorkspace: async () => {
			calls.push("settle");
		},
		authorizeBoot: async () => {
			calls.push("authorize");
			return { bootId: "boot_2" };
		},
		attachBootSession: async ({ bootId }: { bootId: string }) => {
			calls.push(`attach ${bootId}`);
		},
	});
	const endedBoots: unknown[] = [];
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
	stub(sandboxExpiry, { markAwake: async () => "recorded" });
	stub(db, {
		...noBootUnderWay,
		update: () => ({ set: () => ({ where: async () => [] }) }),
	});

	test("the box a promote snapshot stopped is recorded asleep, then woken through authorizeBoot and attached", async () => {
		await wakeAfterStop(ROW, { sessionId: "sess_A" }, "cloudWorkspace.restart");
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "sess_A" }]]);
		expect(calls).toEqual(["settle", "authorize", "attach boot_2"]);
	});

	test("ends the stopped session's boot as restarted before the wake opens the next", async () => {
		endedBoots.length = 0;
		await wakeAfterStop(ROW, { sessionId: "sess_A" }, "cloudWorkspace.restart");
		expect(endedBoots).toEqual([
			["ws_1", { sessionId: "sess_A", reason: "restarted", box: "ws-box" }],
		]);
	});
});

describe("a wake that boots the box", () => {
	const authorized: {
		traceId: string;
		transactionTraceId?: string;
		caller?: string;
	}[] = [];
	const completed: Record<string, unknown>[] = [];
	stub(controlSink, {
		info: (event: string, fields: Record<string, unknown>) => {
			if (event === "wake.completed") completed.push(fields);
		},
	});
	const sets: Record<string, unknown>[] = [];
	const captured: unknown[] = [];
	let phasesWriteError: Error | null = null;
	let stamps: { phase: string; at: number }[] = [];
	let apiPhasesError: Error | null = null;
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { workspaceDrive: "drive-ws" },
			agentCredentialDigest: "digest",
		}),
		apiPhases: () => {
			if (apiPhasesError) throw apiPhasesError;
			return [];
		},
		wakeSandbox: async (args: {
			beforeResume: (box: { memoryMb: number; vcpus: number }) => Promise<void>;
		}) => {
			await args.beforeResume({ memoryMb: 8192, vcpus: 4 });
			return {
				hostTarget: "https://box.test",
				booted: true,
				rebooted: true,
				answer: { stamps, answeredAt: (stamps.at(-1)?.at ?? 0) + 100 },
				expiresAt: null,
				sessionId: "sess_1",
			};
		},
	});
	stub(meter, {
		authorizeBoot: async (args: { traceId: string; caller?: string }) => {
			const active = Sentry.getActiveSpan();
			const transaction = active && Sentry.getRootSpan(active);
			authorized.push({
				traceId: args.traceId,
				transactionTraceId: transaction?.spanContext().traceId,
				caller: args.caller,
			});
			return { bootId: "boot_3" };
		},
		attachBootSession: async () => {},
	});
	stub(sandboxExpiry, { markAwake: async () => "recorded" });
	stub(db, {
		...noBootUnderWay,
		update: () => ({
			set: (values: Record<string, unknown>) => ({
				where: async () => {
					if ("phases" in values && phasesWriteError) throw phasesWriteError;
					sets.push(values);
					return [];
				},
			}),
		}),
	});
	stub(Sentry, {
		captureException: (...args: unknown[]) => captured.push(args),
	});
	beforeEach(() => {
		authorized.length = 0;
		sets.length = 0;
		captured.length = 0;
		phasesWriteError = null;
		apiPhasesError = null;
		const at = Date.now();
		stamps = [
			{ phase: "boot.start", at },
			{ phase: "rootfs.start", at: at + 50 },
			{ phase: "host.ready", at: at + 900 },
		];
	});

	test("names its caller on the boot it authorizes and on wake.completed", async () => {
		completed.length = 0;
		await wakeCloudWorkspace(ROW, { caller: "automation.dispatch" });
		expect(authorized[0]?.caller).toBe("automation.dispatch");
		expect(completed[0]?.["wake.caller"]).toBe("automation.dispatch");
	});

	test("authorizes the boot with the wake's trace id and stores its phases on the row", async () => {
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(authorized[0]?.transactionTraceId).toMatch(/^[0-9a-f]{32}$/);
		expect(authorized[0]?.traceId).toBe(authorized[0]?.transactionTraceId);
		const [start] = stamps;
		expect(sets.filter((set) => "phases" in set)).toEqual([
			{
				phases: [
					{ name: "boot.start", source: "box", at: start?.at, ms: 50 },
					{
						name: "rootfs.start",
						source: "box",
						at: (start?.at ?? 0) + 50,
						ms: 850,
					},
					{
						name: "host.ready",
						source: "box",
						at: (start?.at ?? 0) + 900,
						ms: 100,
					},
				],
			},
		]);
	});

	test("stores at most 64 phases, keeping the last one the host answered after", async () => {
		const at = Date.now();
		stamps = Array.from({ length: 100 }, (_, index) => ({
			phase:
				index === 0
					? "boot.start"
					: index === 99
						? "host.ready"
						: `checkout.cloned-${index}`,
			at: at + index,
		}));
		await wakeCloudWorkspace(ROW, ACCESS);
		const [written] = sets.filter((set) => "phases" in set);
		const phases = written?.phases as { name: string }[];
		expect(phases).toHaveLength(64);
		expect(phases.slice(-2).map((phase) => phase.name)).toEqual([
			"checkout.cloned-62",
			"host.ready",
		]);
	});

	test("a failed phases write or API phase read is reported and the wake still answers", async () => {
		const tags = {
			"cloud_workspace.id": "ws_1",
			"organization.id": "org_1",
			"boot.id": "boot_3",
			"wake.caller": "cloudWorkspace.access",
		};
		phasesWriteError = new Error("db down");
		expect((await wakeCloudWorkspace(ROW, ACCESS)).hostTarget).toBe(
			"https://box.test",
		);
		phasesWriteError = null;
		apiPhasesError = new Error("span gone");
		expect((await wakeCloudWorkspace(ROW, ACCESS)).hostTarget).toBe(
			"https://box.test",
		);
		expect(captured).toEqual([
			[new Error("db down"), { tags }],
			[apiPhasesError, { tags }],
		]);
	});
});

describe("a drive-layout wake", () => {
	const calls: string[] = [];
	let onlyIfRunning: boolean | undefined;
	let box: "running" | "stopped" | "gone" | "unresumable" | "crashed" =
		"stopped";
	let moveWins = true;
	let refused = false;
	let overBurst = false;
	let burstWaits: number[] = [];
	let takes = 0;
	let madeMeanwhile = false;
	const events: string[] = [];
	stub(controlSink, {
		info: (event: string) => void events.push(event),
		warn: (event: string) => void events.push(event),
		error: (event: string) => void events.push(event),
	});
	stub(burstLimit, {
		admitBurst: (
			scope: Parameters<typeof realAdmitBurst>[0],
			vcpus: number,
			options: Parameters<typeof realAdmitBurst>[2],
		) =>
			realAdmitBurst(scope, vcpus, {
				...options,
				take: async () => {
					takes += 1;
					return {
						fitsInMs: burstWaits.shift() ?? (overBurst ? 60_000 : 0),
						vcpusPerMinute: 300,
					};
				},
			}),
	});
	let moveWhere = { sql: "", params: [] as unknown[] };
	let writeWhere = { sql: "", params: [] as unknown[] };
	let movedTo: unknown;
	let bootsUnderWay = 0;
	let joinedStatus = "awake";
	let winnerBoot: string | null = null;
	let createFails = false;
	const openBoots = new Set<string>();
	let wokenBox: unknown;
	let sleeps = 0;
	stub(sandbox.systemClock, {
		sleep: async () => {
			sleeps += 1;
		},
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { vcpus: 4, workspaceDrive: "drive-ws" },
			environment: { sourceKind: "image", sourceRef: "img", region: "sfo1" },
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async (args: {
			onlyIfRunning?: boolean;
			providerSandboxId: string;
		}) => {
			onlyIfRunning = args.onlyIfRunning;
			wokenBox = args.providerSandboxId;
			if (box === "gone") throw new sandbox.SandboxUnavailableError("ws-box");
			if (box === "unresumable")
				throw new sandbox.SandboxUnavailableError(
					"ws-box",
					new APIError(new Response(null, { status: 410 }), {
						json: { error: { code: "snapshot_not_found" } },
					}),
				);
			if (box === "crashed")
				throw new sandbox.SandboxCrashedError("ws-box", {
					edge: "not listening",
					edgeMs: 0,
					probeMs: 0,
				});
			const made = madeMeanwhile && args.providerSandboxId === "ws-made";
			if (box === "stopped" && !made) return null;
			calls.push("boot ws-box again");
			return {
				hostTarget: "https://box.test",
				booted: false,
				rebooted: true,
				answer: { stamps: [] },
				expiresAt: null,
				sessionId: "sess_1",
			};
		},
		describeSandbox: async () => null,
		provisionOnDrive: async ({ name }: { name: string }) => {
			calls.push(`create ${name === "ws-box" ? "ws-box" : "a new box"}`);
			if (createFails) throw new sandbox.CloudWorkspaceNotStartedError();
			return {
				hostTarget: "https://new.test",
				answer: { stamps: [] },
				expiresAt: null,
				sessionId: "sess_2",
			};
		},
		deleteSandbox: async (name: string) => {
			calls.push(`delete ${name}`);
			return true;
		},
		stopSandbox: async (name: string) => {
			calls.push(`stop ${name}`);
			return { sessionId: null };
		},
	});
	const queued: { body: unknown; runLocally: (body: unknown) => unknown }[] =
		[];
	const asleep: unknown[] = [];
	stub(jobs, {
		publishCloudWorkspaceJob: async (job: (typeof queued)[number]) => {
			queued.push(job);
		},
	});
	stub(db.query.cloudWorkspaces, {
		findFirst: async () => ({
			organizationId: ROW.organizationId,
			providerSandboxId: movedTo,
			sandboxExpiresAt: new Date(0),
			sandboxSessionId: "sess_1",
		}),
	});
	stub(sandboxSleep, {
		recordSandboxAsleep: async (id: string, stopped: unknown) => {
			asleep.push([id, stopped]);
		},
		recordBootEnd: async (_scope: unknown, ended: { reason: string }) => {
			calls.push(`end ${ended.reason}`);
		},
	});
	stub(meter, {
		queueSettleWorkspace: async () => {},
		settleWorkspaceNow: async () => {
			calls.push("settle");
		},
		authorizeBoot: async () => {
			calls.push("authorize");
			if (refused) throw new Error("usage refused");
			if (winnerBoot) openBoots.add(winnerBoot);
			return { bootId: winnerBoot };
		},
		attachBootSession: async () => {
			calls.push("attach");
		},
		releaseBoot: async (
			bootId: string,
			_cause: string,
			options: { onlyUnattached?: boolean },
		) => {
			calls.push(`release ${bootId} onlyUnattached=${options?.onlyUnattached}`);
			openBoots.delete(bootId);
		},
	});
	stub(sandboxExpiry, { markAwake: async () => "recorded" });
	stub(db, {
		select: () => ({
			from: () => ({
				where: () => ({
					limit: async () => {
						calls.push("read boots");
						bootsUnderWay -= 1;
						if (bootsUnderWay >= 0) return [{ id: "boot_other" }];
						return [...openBoots].map((id) => ({ id }));
					},
					// biome-ignore lint/suspicious/noThenProperty: the builder is awaited directly too
					then: (resolve: (rows: unknown[]) => void) =>
						resolve([
							{ ...ROW, providerSandboxId: "ws-made", status: joinedStatus },
						]),
				}),
			}),
		}),
		update: () => ({
			set: (values: Record<string, unknown>) => ({
				where: (where: SQL) => ({
					returning: async () => {
						calls.push("move");
						movedTo = values.providerSandboxId;
						moveWhere = new PgDialect().sqlToQuery(where);
						return moveWins ? [{ id: ROW.id }] : [];
					},
					// biome-ignore lint/suspicious/noThenProperty: the builder is awaited directly too
					then: (resolve: (rows: unknown[]) => void) => {
						calls.push(`write ${Object.keys(values).join(",")}`);
						writeWhere = new PgDialect().sqlToQuery(where);
						resolve([]);
					},
				}),
			}),
		}),
	});
	beforeEach(() => {
		calls.length = 0;
		events.length = 0;
		queued.length = 0;
		asleep.length = 0;
		moveWins = true;
		refused = false;
		overBurst = false;
		burstWaits = [];
		takes = 0;
		madeMeanwhile = false;
		bootsUnderWay = 0;
	});

	test("a stopped box is never resumed: the boots settle, the row moves to a new name, that box is made, and the old one goes", async () => {
		box = "stopped";
		const woken = await wakeCloudWorkspace(
			{ ...ROW, status: "asleep" },
			ACCESS,
		);
		expect(onlyIfRunning).toBe(true);
		expect(woken?.hostTarget).toBe("https://new.test");
		expect(calls).toEqual([
			"read boots",
			"settle",
			"authorize",
			"move",
			"create a new box",
			"delete ws-box",
			"write sandboxUrl,bootAgentCredentialDigest",
		]);
		expect(writeWhere.params).toEqual([ROW.id, movedTo]);
		expect(movedTo).not.toBe("ws-box");
	});

	test("a wake that finds another wake's box being made waits for it and boots nothing of its own", async () => {
		box = "running";
		bootsUnderWay = 2;
		sleeps = 0;
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(calls).toEqual([
			"read boots",
			"read boots",
			"read boots",
			"boot ws-box again",
		]);
		expect(sleeps).toBe(2);
		expect(wokenBox).toBe("ws-made");
	});

	test("winner failed, joiner goes on at once", async () => {
		box = "stopped";
		winnerBoot = "boot_winner";
		createFails = true;
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBeInstanceOf(
			sandbox.CloudWorkspaceNotStartedError,
		);
		winnerBoot = null;
		createFails = false;
		expect(calls.slice(-4)).toEqual([
			"create a new box",
			"attach",
			"release boot_winner onlyUnattached=true",
			"read boots",
		]);
		calls.length = 0;
		sleeps = 0;
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(sleeps).toBe(0);
		expect(calls.slice(0, 3)).toEqual(["read boots", "settle", "authorize"]);
	});

	test("a wake that moved the row and made no box queues the watch that records it asleep", async () => {
		box = "stopped";
		createFails = true;
		await expect(
			wakeCloudWorkspace({ ...ROW, status: "awake" }, ACCESS),
		).rejects.toBeInstanceOf(sandbox.CloudWorkspaceNotStartedError);
		createFails = false;
		expect(queued).toHaveLength(1);
		await queued[0]?.runLocally(queued[0].body);
		expect(asleep).toEqual([[ROW.id, { sessionId: "sess_1", box: movedTo }]]);
		expect(movedTo).not.toBe("ws-box");
	});

	test("a joiner whose row was archived during the wait wakes nothing", async () => {
		box = "running";
		bootsUnderWay = 1;
		joinedStatus = "archived";
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBeInstanceOf(
			sandbox.CloudWorkspaceNotStartedError,
		);
		joinedStatus = "awake";
		expect(calls).toEqual(["read boots", "read boots"]);
	});

	test("a usage refusal moves nothing: the row keeps naming its box", async () => {
		box = "stopped";
		refused = true;
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toThrow(
			"usage refused",
		);
		expect(calls).toEqual(["read boots", "settle", "authorize", "read boots"]);
	});

	test("a burst refusal answers 429 before anything is settled or authorized, and is not a failed wake", async () => {
		box = "stopped";
		overBurst = true;
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toMatchObject({
			code: "TOO_MANY_REQUESTS",
		});
		expect(calls).not.toContain("settle");
		expect(calls).not.toContain("authorize");
		expect(events).toContain("boot.refused");
		expect(events).not.toContain("wake.failed");
	});

	test("a wake held back for budget starts again from the row as it is now, and boots nothing when another wake made the box", async () => {
		box = "stopped";
		burstWaits = [1_000];
		madeMeanwhile = true;
		const woken = await wakeCloudWorkspace(ROW, ACCESS);
		expect(woken.hostTarget).toBe("https://box.test");
		expect(wokenBox).toBe("ws-made");
		expect(calls).toEqual(["read boots", "read boots", "boot ws-box again"]);
		expect(events).toContain("boot.paced");
		expect(events).not.toContain("wake.failed");
	});

	test("a wake held back for budget makes its box after the wait and takes the budget once", async () => {
		box = "stopped";
		burstWaits = [1_000];
		const woken = await wakeCloudWorkspace(ROW, ACCESS);
		expect(woken.hostTarget).toBe("https://new.test");
		expect(takes).toBe(2);
		expect(calls.filter((call) => call === "authorize")).toEqual(["authorize"]);
	});

	test("a wake after our own stop is held back, never refused: the box we stopped starts again", async () => {
		box = "stopped";
		overBurst = true;
		const woken = await wakeAfterStop(
			ROW,
			{ sessionId: "sess_1" },
			"cloudWorkspace.restart",
		);
		expect(woken.hostTarget).toBe("https://new.test");
		expect(events).toContain("boot.paced");
		expect(events).not.toContain("boot.refused");
	});

	test.each([
		"stopped",
		"gone",
	] as const)("the move from a %s box is conditional on the old name and a live status, and a wake that lost it makes and stops nothing", async (state) => {
		box = state;
		moveWins = false;
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBeInstanceOf(
			sandbox.CloudWorkspaceNotStartedError,
		);
		expect(calls).toEqual([
			"read boots",
			"settle",
			"authorize",
			"move",
			"read boots",
		]);
		expect(moveWhere.params).toEqual([ROW.id, "ws-box", "awake", "asleep"]);
	});

	test("a box that is gone is made again by the row's own name once the row still names it", async () => {
		box = "gone";
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(calls).toEqual([
			"read boots",
			"settle",
			"authorize",
			"move",
			"create ws-box",
			"write sandboxUrl,bootAgentCredentialDigest",
		]);
		expect(moveWhere.params).toEqual([ROW.id, "ws-box", "awake", "asleep"]);
		expect(writeWhere.params).toEqual([ROW.id, "ws-box"]);
	});

	test("a box that stopped under the wake with nothing to resume is replaced under a new name", async () => {
		box = "unresumable";
		await wakeCloudWorkspace(ROW, ACCESS);
		expect(calls).toEqual([
			"read boots",
			"settle",
			"authorize",
			"move",
			"create a new box",
			"delete ws-box",
			"write sandboxUrl,bootAgentCredentialDigest",
		]);
		expect(movedTo).not.toBe("ws-box");
	});

	test("a wake during provision boots the running box again and never stops or replaces it", async () => {
		box = "running";
		await wakeCloudWorkspace({ ...ROW, status: "awake" }, ACCESS);
		expect(calls).toEqual(["read boots", "boot ws-box again"]);
	});

	test("a box that crashed is stopped and its boot ended as crashed, then replaced like a stopped one", async () => {
		box = "crashed";
		await wakeCloudWorkspace({ ...ROW, status: "awake" }, ACCESS);
		expect(calls).toEqual([
			"read boots",
			"stop ws-box",
			"end crashed",
			"settle",
			"authorize",
			"move",
			"create a new box",
			"delete ws-box",
			"write sandboxUrl,bootAgentCredentialDigest",
		]);
	});

	test("handing sign-ins to a crashed box neither stops nor replaces it", async () => {
		box = "crashed";
		expect(
			await wakeCloudWorkspace(ROW, {
				adoptSignIns: true,
				caller: "cloudWorkspace.applySignIns",
			}),
		).toBeNull();
		expect(calls).toEqual([]);
	});
});

describe("a wake whose awake record does not land", () => {
	const stopped: string[] = [];
	const events: string[] = [];
	const captured: unknown[][] = [];
	let markAwake = async () => "moved";
	stub(Sentry, {
		captureException: (...args: unknown[]) => captured.push(args),
	});
	stub(controlSink, {
		error: (event: string) => void events.push(event),
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({ claim: { workspaceDrive: "drive-ws" } }),
		wakeSandbox: async () => ({
			hostTarget: "https://box.test",
			answer: { stamps: [] },
			expiresAt: new Date(Date.now() + 60_000),
			sessionId: "sess_B",
		}),
		stopSandbox: async (name: string) => void stopped.push(name),
	});
	stub(sandboxExpiry, { markAwake: () => markAwake() });
	stub(db, noBootUnderWay);

	test("fails with the write's error, logged as wake.failed and reported with the workspace's tags", async () => {
		const down = new Error("db down");
		markAwake = () => Promise.reject(down);
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBe(down);
		expect(events).toEqual(["wake.failed"]);
		expect(captured).toEqual([
			[
				down,
				{ tags: expect.objectContaining({ "cloud_workspace.id": "ws_1" }) },
			],
		]);
	});

	test("stops the box and asks the client to try again when the row moved to another box", async () => {
		markAwake = async () => "moved";
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBeInstanceOf(
			sandbox.CloudWorkspaceNotStartedError,
		);
		expect(stopped).toEqual(["ws-box"]);
	});
});

describe("a wake that fails while another wake may be under way", () => {
	const resuming = new Error("Status code 409 is not ok: sandbox is resuming");
	const events: string[] = [];
	let otherBoots: Array<{ id: string }> = [];
	let bootsWhere: { sql: string; params: unknown[] } | undefined;
	let current: Record<string, unknown> = {};
	let clock = 0;
	let sleeps = 0;
	let waking = false;
	let stoppedBox = false;
	beforeEach(() => {
		waking = false;
		stoppedBox = false;
		events.length = 0;
		clock = 0;
		sleeps = 0;
	});
	stub(controlSink, {
		info: (event: string) => void events.push(event),
		warn: (event: string) => void events.push(event),
		error: (event: string) => void events.push(event),
	});
	stub(sandbox.systemClock, {
		now: () => clock,
		sleep: async (ms: number) => {
			clock += ms;
			sleeps += 1;
		},
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({ claim: { workspaceDrive: "drive-ws" } }),
		wakeSandbox: async (args: {
			beforeResume: (box: { memoryMb: number; vcpus: number }) => Promise<void>;
		}) => {
			waking = true;
			if (stoppedBox) return null;
			await args.beforeResume({ memoryMb: 8192, vcpus: 4 });
			throw resuming;
		},
	});
	stub(burstLimit, {
		admitBurst: (
			scope: Parameters<typeof realAdmitBurst>[0],
			vcpus: number,
			options: Parameters<typeof realAdmitBurst>[2],
		) =>
			realAdmitBurst(scope, vcpus, {
				...options,
				take: async () => ({ fitsInMs: 60_000, vcpusPerMinute: 300 }),
			}),
	});
	stub(meter, {
		authorizeBoot: async () => ({ bootId: "boot_lost" }),
		attachBootSession: async () => {},
		releaseBoot: async () => {},
	});
	stub(db, {
		select: () => ({
			from: (table: unknown) =>
				table === cloudWorkspaceBoots
					? {
							where: (where: SQL) => {
								bootsWhere = new PgDialect().sqlToQuery(where);
								return { limit: async () => (waking ? otherBoots : []) };
							},
						}
					: { where: async () => [current] },
		}),
	});

	test("answers with the box the other wake records on a new session, and logs wake.superseded", async () => {
		otherBoots = [{ id: "boot_won" }];
		current = {
			status: "awake",
			sandboxSessionId: "sess_won",
			sandboxUrl: "https://won.test",
		};
		const woken = await wakeCloudWorkspace(
			{
				...ROW,
				sandboxSessionId: "sess_old",
			} as Row,
			ACCESS,
		);
		expect(woken.hostTarget).toBe("https://won.test");
		expect(events).toContain("wake.superseded");
		expect(events).not.toContain("wake.failed");
	});

	test("a wake refused for budget still answers with the box another wake is making", async () => {
		stoppedBox = true;
		otherBoots = [{ id: "boot_won" }];
		current = {
			status: "awake",
			sandboxSessionId: "sess_won",
			sandboxUrl: "https://won.test",
		};
		const woken = await wakeCloudWorkspace(
			{ ...ROW, sandboxSessionId: "sess_old" } as Row,
			ACCESS,
		);
		expect(woken.hostTarget).toBe("https://won.test");
		expect(events).toContain("boot.refused");
		expect(events).not.toContain("wake.failed");
	});

	test("with no other wake under way, fails at once with its own error", async () => {
		otherBoots = [];
		current = {
			status: "awake",
			sandboxSessionId: "sess_old",
			sandboxUrl: "https://box.test",
		};
		await expect(
			wakeCloudWorkspace(
				{ ...ROW, sandboxSessionId: "sess_old" } as Row,
				ACCESS,
			),
		).rejects.toBe(resuming);
		expect(events).toContain("wake.failed");
		expect(events).not.toContain("wake.superseded");
		expect(sleeps).toBe(0);
	});

	test("never answers with the session the row held when it started, and rethrows its own error at the deadline", async () => {
		otherBoots = [{ id: "boot_old" }];
		current = {
			status: "awake",
			sandboxSessionId: "sess_old",
			sandboxUrl: "https://crashed.test",
		};
		await expect(
			wakeCloudWorkspace(
				{ ...ROW, sandboxSessionId: "sess_old" } as Row,
				ACCESS,
			),
		).rejects.toBe(resuming);
		expect(events).toContain("wake.failed");
		expect(events).not.toContain("wake.superseded");
		expect(sleeps).toBeGreaterThan(0);
		expect(clock).toBeGreaterThanOrEqual(sandbox.WAKE_READY_DEADLINE_MS);
	});

	test("counts only another open boot of this workspace from the last 60 s that has no session yet", async () => {
		otherBoots = [];
		await expect(wakeCloudWorkspace(ROW, ACCESS)).rejects.toBe(resuming);
		expect(bootsWhere?.sql).toBe(
			'("cloud_workspace_boots"."cloud_workspace_id" = $1 and "cloud_workspace_boots"."stopped_at" is null and "cloud_workspace_boots"."vercel_session_id" is null and "cloud_workspace_boots"."id" <> $2 and "cloud_workspace_boots"."started_at" > now() - interval \'60 seconds\')',
		);
		expect(bootsWhere?.params).toEqual([ROW.id, "boot_lost"]);
	});
});

describe("wakeFailureFields", () => {
	test("a box that never answered names the last boot phase it reached", () => {
		const error = new sandbox.SandboxNotReadyError("sbx_1", [
			{ phase: "boot.start", at: 1_000 },
			{ phase: "host.exec", at: 4_200 },
		]);
		expect(wakeFailureFields(error)).toEqual({
			"failure.reason": "host_not_ready",
			"failure.last_phase": "host.exec",
		});
	});

	test("a provider refusal gives its status and code, and a 429 its own reason", () => {
		const limited = new APIError(new Response(null, { status: 429 }), {
			message: "Sandbox vCPU allocation limit exceeded",
			json: { error: { code: "rate_limit_exceeded" } },
		});
		expect(wakeFailureFields(limited)).toEqual({
			"failure.reason": "provider_rate_limited",
			"failure.status": 429,
			"failure.code": "rate_limit_exceeded",
		});
		expect(
			wakeFailureFields(new APIError(new Response(null, { status: 500 }))),
		).toEqual({ "failure.reason": "provider_error", "failure.status": 500 });
	});

	test("any other error gives its name, code and status, never its message", () => {
		const error = Object.assign(new TypeError("fetch failed: secret"), {
			code: "ECONNRESET",
			status: 502,
		});
		expect(wakeFailureFields(error)).toEqual({
			"failure.reason": "TypeError",
			"failure.code": "ECONNRESET",
			"failure.status": 502,
		});
		expect(wakeFailureFields("boom")).toEqual({ "failure.reason": "unknown" });
	});
});
