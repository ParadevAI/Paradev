import { beforeEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { autumnClient } from "@superset/auth/autumn";
import * as billing from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots, cloudWorkspaces } from "@superset/db/schema";
import { APIError } from "@vercel/sandbox";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import { userError } from "../../i18n-error";
import * as realtime from "../../lib/realtime";
import * as sandbox from "../../lib/sandbox";
import * as meter from "./meter";
import * as sandboxExpiry from "./sandbox-expiry";
import * as sandboxSleep from "./sandbox-sleep";
import {
	markSandboxUnavailable,
	restartCloudWorkspace,
	wakeAfterStop,
	wakeCloudWorkspace,
} from "./wake";

type Row = Parameters<typeof wakeCloudWorkspace>[0];
const ROW = {
	id: "ws_1",
	organizationId: "org_1",
	providerSandboxId: "ws-box",
	sandboxUrl: "https://box.test",
	bootAgentCredentialDigest: "digest",
} as Row;

describe("restartCloudWorkspace", () => {
	const recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
	let gone = false;
	stub(sandbox, {
		describeSandbox: async () => {
			if (gone) throw new sandbox.SandboxUnavailableError("ws-box");
			return { running: true };
		},
		stopAndSnapshot: async () => ({ sessionId: "session_1" }),
		buildSandboxClaim: async () => {
			throw new Error("wake not under test");
		},
	});
	stub(meter, { queueSettleWorkspace: async () => {} });
	stub(sandboxSleep, {
		recordSandboxAsleep: async (
			id: string,
			stopped: { sessionId: string | null },
		) => {
			recordedAsleep.push([id, stopped]);
		},
		recordBootEnd: async () => {},
	});

	test("records asleep only for the session it stopped, before the wake", async () => {
		await expect(
			restartCloudWorkspace({
				id: "ws_1",
				providerSandboxId: "ws-box",
			} as Parameters<typeof restartCloudWorkspace>[0]),
		).rejects.toThrow("wake not under test");
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "session_1" }]]);
	});

	test("a box that is gone is not stopped: the restart is a wake, which makes it again", async () => {
		recordedAsleep.length = 0;
		gone = true;
		await expect(
			restartCloudWorkspace({
				id: "ws_1",
				providerSandboxId: "ws-box",
			} as Parameters<typeof restartCloudWorkspace>[0]),
		).rejects.toThrow("wake not under test");
		gone = false;
		expect(recordedAsleep).toEqual([]);
	});
});

describe("a keepalive wake of a serving box", () => {
	const logged: unknown[] = [];
	stub(Sentry.logger, {
		info: (...args: unknown[]) => logged.push(args),
		warn: (...args: unknown[]) => logged.push(args),
		error: (...args: unknown[]) => logged.push(args),
	});
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: {},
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
	stub(sandboxExpiry, { recordSandboxAwake: async () => {} });

	test("writes no control record", async () => {
		await wakeCloudWorkspace(ROW);
		expect(logged).toEqual([]);
	});
});

describe("wakeAfterStop", () => {
	const calls: string[] = [];
	const recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: {},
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
			recordedAsleep.push([id, stopped]);
		},
		recordBootEnd: async (
			scope: { cloudWorkspaceId: string },
			ended: unknown,
		) => {
			endedBoots.push([scope.cloudWorkspaceId, ended]);
		},
	});
	stub(sandboxExpiry, { recordSandboxAwake: async () => {} });
	stub(db, { update: () => ({ set: () => ({ where: async () => [] }) }) });

	test("the box a promote snapshot stopped is recorded asleep, then woken through authorizeBoot and attached", async () => {
		await wakeAfterStop(ROW, { sessionId: "sess_A" });
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "sess_A" }]]);
		expect(calls).toEqual(["settle", "authorize", "attach boot_2"]);
	});

	test("ends the stopped session's boot as restarted before the wake opens the next", async () => {
		endedBoots.length = 0;
		await wakeAfterStop(ROW, { sessionId: "sess_A" });
		expect(endedBoots).toEqual([
			["ws_1", { sessionId: "sess_A", reason: "restarted" }],
		]);
	});
});

describe("a wake that boots the box", () => {
	const authorized: { traceId: string; transactionTraceId?: string }[] = [];
	const sets: Record<string, unknown>[] = [];
	const captured: unknown[] = [];
	let phasesWriteError: Error | null = null;
	let stamps: { phase: string; at: number }[] = [];
	let apiPhasesError: Error | null = null;
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: {},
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
		authorizeBoot: async (args: { traceId: string }) => {
			const active = Sentry.getActiveSpan();
			const transaction = active && Sentry.getRootSpan(active);
			authorized.push({
				traceId: args.traceId,
				transactionTraceId: transaction?.spanContext().traceId,
			});
			return { bootId: "boot_3" };
		},
		attachBootSession: async () => {},
	});
	stub(sandboxExpiry, { recordSandboxAwake: async () => {} });
	stub(db, {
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

	test("authorizes the boot with the wake's trace id and stores its phases on the row", async () => {
		await wakeCloudWorkspace(ROW);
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
		await wakeCloudWorkspace(ROW);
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
		};
		phasesWriteError = new Error("db down");
		expect((await wakeCloudWorkspace(ROW)).hostTarget).toBe("https://box.test");
		phasesWriteError = null;
		apiPhasesError = new Error("span gone");
		expect((await wakeCloudWorkspace(ROW)).hostTarget).toBe("https://box.test");
		expect(captured).toEqual([
			[new Error("db down"), { tags }],
			[apiPhasesError, { tags }],
		]);
	});
});

describe("a refused wake", () => {
	const calls: string[] = [];
	const recordedAsleep: Array<[string, { sessionId: string | null }]> = [];
	let resumedSession: { sessionId: string; expiresAt: Date } | undefined;
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: {},
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async (args: {
			beforeResume: (box: {
				memoryMb: number;
				vcpus: number;
				resumedSession?: { sessionId: string; expiresAt: Date };
			}) => Promise<void>;
		}) => {
			await args.beforeResume({ memoryMb: 16_384, vcpus: 8, resumedSession });
		},
		describeSandbox: async () => ({
			running: true,
			expiresAt: new Date(Date.now() + 60_000),
			sessionId: "sess_B",
		}),
		stopSandbox: async () => {
			calls.push("stop");
			return { sessionId: "sess_C" };
		},
	});
	stub(meter, {
		authorizeBoot: async () => {
			throw userError({
				code: "FORBIDDEN",
				message: "limit reached",
				i18nKey: "serverError.cloudWorkspace.usageLimitReached",
			});
		},
	});
	stub(sandboxExpiry, {
		recordSandboxAwake: async (_: string, session: { sessionId: string }) => {
			calls.push(`awake ${session.sessionId}`);
		},
	});
	stub(sandboxSleep, {
		recordSandboxAsleep: async (
			id: string,
			stopped: { sessionId: string | null },
		) => {
			recordedAsleep.push([id, stopped]);
		},
	});
	beforeEach(() => {
		calls.length = 0;
		recordedAsleep.length = 0;
	});

	test("stops the box a call here resumed, and records it asleep for that session", async () => {
		resumedSession = {
			sessionId: "sess_C",
			expiresAt: new Date(Date.now() + 60_000),
		};
		await expect(wakeCloudWorkspace(ROW)).rejects.toThrow("limit reached");
		expect(calls).toEqual(["awake sess_C", "stop"]);
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "sess_C" }]]);
	});

	test("leaves alone a box another wake authorized and resumed meanwhile", async () => {
		resumedSession = undefined;
		await expect(wakeCloudWorkspace(ROW)).rejects.toThrow("limit reached");
		expect(calls).toEqual([]);
		expect(recordedAsleep).toEqual([]);
	});
});

/** The row update a failure makes; `moved` says whether the row was still in a `from` status. */
function rowUpdate(moved: boolean, sets: unknown[] = []) {
	return {
		update: () => ({
			set: (values: unknown) => {
				sets.push(values);
				return {
					where: () => ({
						returning: async () => (moved ? [{ id: "ws_1" }] : []),
					}),
				};
			},
		}),
	};
}

describe("markSandboxUnavailable", () => {
	stub(realtime, { nudge: () => {} });

	describe("when the row moves to failed", () => {
		const captured: unknown[] = [];
		stub(db, rowUpdate(true));
		stub(Sentry, {
			captureException: (...args: unknown[]) => captured.push(args),
		});

		test("captures the error with the ids as tags", async () => {
			const error = new sandbox.SandboxUnavailableError("ws-box");
			await markSandboxUnavailable(ROW, error);
			expect(captured).toEqual([
				[
					error,
					{
						tags: { "cloud_workspace.id": "ws_1", "organization.id": "org_1" },
					},
				],
			]);
		});
	});

	describe("records why the sandbox is unavailable", () => {
		const failed: unknown[] = [];
		stub(db, rowUpdate(true, failed));
		stub(Sentry, { captureException: () => "" });

		test("a 404 is sandbox_gone and a 410 is snapshot_expired", async () => {
			const unavailable = (status: number) =>
				new sandbox.SandboxUnavailableError(
					"ws-box",
					new APIError(new Response(null, { status })),
				);
			await markSandboxUnavailable(ROW, unavailable(404));
			await markSandboxUnavailable(ROW, unavailable(410));
			expect(failed).toEqual([
				{
					sandboxUrl: null,
					failureReason: "sandbox_gone",
					failedAt: expect.any(Date),
					status: "failed",
				},
				{
					sandboxUrl: null,
					failureReason: "snapshot_expired",
					failedAt: expect.any(Date),
					status: "failed",
				},
			]);
		});
	});

	describe("when the row was already moved", () => {
		const captured: unknown[] = [];
		stub(db, rowUpdate(false));
		stub(Sentry, {
			captureException: (...args: unknown[]) => captured.push(args),
		});

		test("does not capture it again", async () => {
			await markSandboxUnavailable(
				ROW,
				new sandbox.SandboxUnavailableError("ws-box"),
			);
			expect(captured).toEqual([]);
		});
	});
});

describe("a drive-layout wake", () => {
	const calls: string[] = [];
	let onlyIfRunning: boolean | undefined;
	let box: "running" | "stopped" | "gone" | "crashed" = "stopped";
	let moveWins = true;
	let driveHeldByAnother = false;
	let refused = false;
	let moveWhere = { sql: "", params: [] as unknown[] };
	let writeWhere = { sql: "", params: [] as unknown[] };
	let movedTo: unknown;
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { vcpus: 4, workspaceDrive: "drive-ws" },
			environment: { sourceKind: "image", sourceRef: "img", region: "sfo1" },
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async (args: { onlyIfRunning?: boolean }) => {
			onlyIfRunning = args.onlyIfRunning;
			if (box === "gone") throw new sandbox.SandboxUnavailableError("ws-box");
			if (box === "crashed") throw new sandbox.SandboxCrashedError("ws-box");
			if (box === "stopped") return null;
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
		provisionOnDrive: async ({
			name,
			confirmOwner,
		}: {
			name: string;
			confirmOwner: () => Promise<unknown>;
		}) => {
			if (driveHeldByAnother) await confirmOwner();
			calls.push(`create ${name === "ws-box" ? "ws-box" : "a new box"}`);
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
	stub(meter, {
		settleWorkspaceNow: async () => {
			calls.push("settle");
		},
		authorizeBoot: async () => {
			calls.push("authorize");
			if (refused) throw new Error("usage refused");
			return { bootId: null };
		},
	});
	stub(sandboxExpiry, { recordSandboxAwake: async () => {} });
	stub(db, {
		select: () => ({
			from: () => ({
				where: async (where: SQL) => {
					calls.push("confirm");
					moveWhere = new PgDialect().sqlToQuery(where);
					return moveWins ? [{ id: ROW.id }] : [];
				},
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
		moveWins = true;
		driveHeldByAnother = false;
		refused = false;
	});

	test("a stopped box is never resumed: the boots settle, the row moves to a new name, that box is made, and the old one goes", async () => {
		box = "stopped";
		const woken = await wakeCloudWorkspace({ ...ROW, status: "asleep" });
		expect(onlyIfRunning).toBe(true);
		expect(woken?.hostTarget).toBe("https://new.test");
		expect(calls).toEqual([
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

	test("a usage refusal moves nothing: the row keeps naming its box", async () => {
		box = "stopped";
		refused = true;
		await expect(wakeCloudWorkspace(ROW)).rejects.toThrow("usage refused");
		expect(calls).toEqual(["settle", "authorize"]);
	});

	test.each([
		"stopped",
		"gone",
	] as const)("the move from a %s box is conditional on the old name and a live status, and a wake that lost it makes and stops nothing", async (state) => {
		box = state;
		moveWins = false;
		await expect(wakeCloudWorkspace(ROW)).rejects.toBeInstanceOf(
			sandbox.CloudWorkspaceNotStartedError,
		);
		expect(calls).toEqual([
			"settle",
			"authorize",
			state === "gone" ? "confirm" : "move",
		]);
		expect(moveWhere.params).toEqual([ROW.id, "ws-box", "awake", "asleep"]);
	});

	test("a box that is gone is made again by the row's own name once a read sees the row still name it", async () => {
		box = "gone";
		await wakeCloudWorkspace(ROW);
		expect(calls).toEqual([
			"settle",
			"authorize",
			"confirm",
			"create ws-box",
			"write sandboxUrl,bootAgentCredentialDigest",
		]);
		expect(moveWhere.params).toEqual([ROW.id, "ws-box", "awake", "asleep"]);
		expect(writeWhere.params).toEqual([ROW.id, "ws-box"]);
	});

	test("before a drive holder is stopped, a read sees the row still name the wake's box", async () => {
		box = "stopped";
		driveHeldByAnother = true;
		await wakeCloudWorkspace(ROW);
		expect(calls.filter((call) => call === "move")).toHaveLength(1);
		expect(calls).toContain("confirm");
		expect(moveWhere.params).toEqual([ROW.id, movedTo, "awake", "asleep"]);
	});

	test("a wake during provision boots the running box again and never stops or replaces it", async () => {
		box = "running";
		await wakeCloudWorkspace({ ...ROW, status: "awake" });
		expect(calls).toEqual(["boot ws-box again"]);
	});

	test("a box that crashed is stopped first, then replaced like a stopped one", async () => {
		box = "crashed";
		await wakeCloudWorkspace({ ...ROW, status: "awake" });
		expect(calls).toEqual([
			"stop ws-box",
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
		expect(await wakeCloudWorkspace(ROW, { adoptSignIns: true })).toBeNull();
		expect(calls).toEqual([]);
	});

	test("handing sign-ins to a stopped box makes no box", async () => {
		box = "stopped";
		expect(await wakeCloudWorkspace(ROW, { adoptSignIns: true })).toBeNull();
		expect(calls).toEqual([]);
	});
});

describe("a drive-layout replace wake, metered for real", () => {
	type BootRow = Record<string, unknown> & {
		id: string;
		vercelSessionId: string | null;
		stoppedAt: Date | null;
	};
	const boots: BootRow[] = [];
	const session = (id: string) => ({
		id,
		startedAt: Date.now(),
		endedAt: null,
		memoryMb: 8192,
		vcpus: 4,
	});
	const bootIn = (where: SQL) =>
		new PgDialect()
			.sqlToQuery(where)
			.params.find((param) => String(param).startsWith("boot_"));
	const authorizeBoot = meter.authorizeBoot;
	let settleAfterAuthorize = false;
	stub(meter, {
		authorizeBoot: async (args: Parameters<typeof authorizeBoot>[0]) => {
			const authorized = await authorizeBoot(args, { billingEnabled: true });
			if (settleAfterAuthorize && authorized.bootId) {
				await meter.settleBoot(authorized.bootId);
			}
			return authorized;
		},
	});
	stub(billing, { ensureAutumnCustomer: async () => ({ id: "org_1" }) });
	stub(autumnClient, {
		check: async () => ({ allowed: true, balance: {}, flag: null }),
	});
	stub(autumnClient.balances, { finalize: async () => ({}) });
	stub(sandbox, {
		buildSandboxClaim: async () => ({
			claim: { vcpus: 4, workspaceDrive: "drive-ws" },
			environment: { sourceKind: "image", sourceRef: "img", region: "sfo1" },
			agentCredentialDigest: "digest",
		}),
		wakeSandbox: async () => null,
		provisionOnDrive: async () => ({
			hostTarget: "https://new.test",
			answer: { stamps: [] },
			expiresAt: null,
			sessionId: "sess_new",
		}),
		deleteSandbox: async () => true,
		findSandboxSession: async (name: string) => ({
			session: session(
				name === ROW.providerSandboxId ? "sess_old" : "sess_new",
			),
		}),
	});
	stub(sandboxExpiry, { recordSandboxAwake: async () => {} });
	stub(db, {
		insert: () => ({
			values: async (values: BootRow) => {
				boots.push({ ...values, vercelSessionId: null, stoppedAt: null });
			},
		}),
		select: () => {
			let table: unknown;
			const query = {
				from: (from: unknown) => {
					table = from;
					return query;
				},
				leftJoin: () => query,
				where: async (where: SQL) => {
					if (table !== cloudWorkspaceBoots) {
						return [{ providerSandboxId: ROW.providerSandboxId }];
					}
					const id = bootIn(where);
					return boots.filter((boot) =>
						id ? boot.id === id : boot.stoppedAt === null,
					);
				},
			};
			return query;
		},
		update: (table: unknown) => ({
			set: (values: Partial<BootRow>) => ({
				where: (where: SQL) => {
					const boot = boots.find((row) => row.id === bootIn(where));
					const onlyOpen = new PgDialect()
						.sqlToQuery(where)
						.sql.includes('"stopped_at" is null');
					const matched =
						table === cloudWorkspaces ||
						(boot &&
							("vercelSessionId" in values
								? boot.vercelSessionId === null &&
									(!onlyOpen || boot.stoppedAt === null) &&
									!boots.some(
										(other) => other.vercelSessionId === values.vercelSessionId,
									)
								: !values.settleLeaseUntil || boot.stoppedAt === null));
					if (matched && boot) Object.assign(boot, values);
					const rows = Promise.resolve(matched ? [{ id: ROW.id }] : []);
					return Object.assign(rows, { returning: () => rows });
				},
			}),
		}),
	});

	test("ends with an open boot that holds the new box's session", async () => {
		boots.length = 0;
		boots.push({
			id: "boot_previous",
			vercelSessionId: "sess_old",
			stoppedAt: new Date(),
		});
		await wakeCloudWorkspace({ ...ROW, status: "asleep" });
		const [, boot] = boots;
		expect(boot).toMatchObject({
			vercelSessionId: "sess_new",
			stoppedAt: null,
		});
	});

	test("a settle that closes the new boot before the move leaves the new session to no boot, so the reconcile adopts and bills it", async () => {
		boots.length = 0;
		boots.push({
			id: "boot_previous",
			vercelSessionId: "sess_old",
			stoppedAt: new Date(),
		});
		settleAfterAuthorize = true;
		await wakeCloudWorkspace({ ...ROW, status: "asleep" });
		settleAfterAuthorize = false;
		const [, boot] = boots;
		expect(boot?.stoppedAt).not.toBeNull();
		expect(boots.some((row) => row.vercelSessionId === "sess_new")).toBe(false);
	});
});
