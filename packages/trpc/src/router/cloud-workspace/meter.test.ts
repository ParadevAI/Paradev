import { beforeEach, describe, expect, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { autumnClient } from "@superset/auth/autumn";
import * as billing from "@superset/auth/billing";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots, users } from "@superset/db/schema";
import { AutumnError } from "autumn-js";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as realtime from "../../lib/realtime";
import type { BoxSession } from "../../lib/sandbox";
import * as sandbox from "../../lib/sandbox";
import { sessionEndedAt } from "../../lib/sandbox/vercel";
import * as jobs from "./jobs";
import {
	assertMayBoot,
	attachBootSession,
	authorizeBoot,
	gbMinutes,
	lockIdFor,
	reconcileCloudWorkspaceUsage,
	refusalFor,
	releaseBoot,
	settleBoot,
	settleOrganizationNow,
	settleWorkspaceNow,
} from "./meter";
import * as reap from "./reap";
import * as sandboxSleep from "./sandbox-sleep";
import * as teardown from "./teardown";
import { retireWorkspace } from "./wait";

const MINUTE = 60_000;
const NOW = Date.now();

let boot: Record<string, unknown> | null;
/** Open boots a select returns; the one `boot` when null. */
let openBoots: Record<string, unknown>[] | null;
let session: BoxSession | null;
/** The box `session` ran on. */
let sessionBox: string;
let renewalAllowed: boolean;
let remaining: number;
/** Another box took the rest first. */
let restRefused: boolean;
let restError: Error | null;
let finalizeError: Error | null;
let duringFinalize: () => void;
let trackError: Error | null;
let duringTrack: (value: number) => void;
let renewalError: Error | null;
let writes: Record<string, unknown>[];
let autumnCalls: { method: string; params: unknown; headers?: unknown }[];
let stopped: string[];
let boxRunning: boolean;
let tornDown: boolean;
let creatorId: string | null;
let delayedSettles: number[];
let updateMatches: boolean;
let onSelect: () => void;
let insertConflicts: boolean;
let insertError: Error | null;
let usageRowError: Error | null;
let reported: unknown[];
let queuedSettles: string[];
let queueError: Error | null;
let listed: BoxSession[];
type UsageEvent = {
	featureId: string;
	value: number;
	properties: Record<string, unknown>;
};
let usageEvents: UsageEvent[] | null;
let reservations: Map<string, UsageEvent>;
let wheres: SQL[];

function chain(rows: () => unknown[], onFrom?: (table: unknown) => void) {
	const link = {
		set: (values: Record<string, unknown>) => {
			writes.push(values);
			return link;
		},
		from: (table: unknown) => {
			onFrom?.(table);
			return link;
		},
		leftJoin: () => link,
		where: (where: SQL) => {
			wheres.push(where);
			return Object.assign(Promise.resolve().then(rows), {
				returning: async () => rows(),
				limit: async () => rows(),
			});
		},
	};
	return link;
}

stub(db, {
	update: () => chain(() => (boot && updateMatches ? [boot] : [])),
	insert: () => ({
		values: (values: Record<string, unknown>) => {
			writes.push(values);
			return Object.assign(Promise.resolve(), {
				onConflictDoNothing: () =>
					Object.assign(
						"feature" in values && usageRowError
							? Promise.reject(usageRowError)
							: Promise.resolve(),
						{
							returning: async () => {
								if (insertError) throw insertError;
								return insertConflicts ? [] : [{ id: values.id }];
							},
						},
					),
			});
		},
	}),
	select: () => {
		let source: unknown;
		return chain(
			() => {
				onSelect();
				if (source === cloudWorkspaceBoots) {
					return openBoots ?? (boot ? [boot] : []);
				}
				if (source === users) {
					return [{ name: "Ada Lovelace", email: "ada@example.com" }];
				}
				return [
					{
						id: "ws_1",
						organizationId: "org_1",
						providerSandboxId: "ws-box",
						createdByUserId: creatorId,
						userName: "Ada Lovelace",
						userEmail: "ada@example.com",
					},
				];
			},
			(table) => {
				source = table;
			},
		);
	},
});
stub(sandbox, {
	findSandboxSession: async (box: string) => ({
		session: box === sessionBox ? session : null,
	}),
	listSandboxSessions: async () => listed,
	stopSandbox: async (id: string) => {
		stopped.push(id);
		const wasRunning = boxRunning;
		if (wasRunning) {
			boxRunning = false;
			session = { ...(session as BoxSession), endedAt: NOW - MINUTE };
		}
		return { sessionId: "session_1", wasRunning };
	},
});
stub(teardown, {
	teardownBox: async () => {
		tornDown = true;
		session = null;
		return true;
	},
});
stub(reap, { reapWorkspaceFiles: async () => {} });
stub(realtime, { nudge: () => {} });
stub(Sentry, {
	captureException: (error: unknown) => {
		reported.push(error);
		return "";
	},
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
stub(jobs, {
	publishCloudWorkspaceJob: async (job: {
		delaySeconds?: number;
		body: { bootId: string };
	}) => {
		if (queueError) throw queueError;
		delayedSettles.push(job.delaySeconds ?? 0);
		queuedSettles.push(job.body.bootId);
	},
});
stub(autumnClient, {
	check: async (params: unknown) => {
		autumnCalls.push({ method: "check", params });
		if (renewalError) throw renewalError;
		const check = params as Parameters<typeof autumnClient.check>[0];
		if (restError && check.requiredBalance === remaining) throw restError;
		if (usageEvents && check.lock && renewalAllowed) {
			const event = {
				featureId: check.featureId,
				value: check.requiredBalance ?? 1,
				properties: check.properties ?? {},
			};
			reservations.set(check.lock.lockId, event);
			usageEvents.push(event);
		}
		const restFits =
			!restRefused &&
			remaining > 0 &&
			(check.requiredBalance ?? 0) <= remaining;
		return {
			allowed: renewalAllowed || restFits,
			balance: { remaining },
			flag: null,
		};
	},
	track: async (params: unknown, options?: { headers?: unknown }) => {
		autumnCalls.push({ method: "track", params, headers: options?.headers });
		if (trackError) throw trackError;
		const track = params as Parameters<typeof autumnClient.track>[0];
		duringTrack(track.value ?? 1);
		if (usageEvents && track.featureId) {
			usageEvents.push({
				featureId: track.featureId,
				value: track.value ?? 1,
				properties: track.properties ?? {},
			});
		}
		return { balance: {} };
	},
});
stub(autumnClient.balances, {
	finalize: async (params: unknown, options?: { headers?: unknown }) => {
		autumnCalls.push({ method: "finalize", params, headers: options?.headers });
		duringFinalize();
		if (finalizeError) throw finalizeError;
		const finalize = params as Parameters<
			typeof autumnClient.balances.finalize
		>[0];
		const reservation = reservations.get(finalize.lockId);
		if (usageEvents && reservation) {
			const finalValue =
				finalize.action === "release"
					? 0
					: (finalize.overrideValue ?? reservation.value);
			usageEvents.push({
				featureId: reservation.featureId,
				value: finalValue - reservation.value,
				properties: finalize.properties ?? reservation.properties,
			});
			reservations.delete(finalize.lockId);
		}
		return { success: true };
	},
});

const dialect = new PgDialect();

/** The usage rows a write appends to the boot's pending list. */
function pendingOf(write: Record<string, unknown> | undefined) {
	const value = write?.pendingUsageEvents;
	if (value === undefined) return undefined;
	const { params } = dialect.sqlToQuery(value as SQL);
	return JSON.parse(String(params.at(-1)));
}

/** The end reason a write sets: a value, or the SQL that keeps one already written. */
function endReasonOf(write: Record<string, unknown> | undefined) {
	const value = write?.endReason;
	if (typeof value === "string" || value === undefined) return value;
	const { sql, params } = dialect.sqlToQuery(value as SQL);
	return `${sql} ${JSON.stringify(params)}`;
}

function usageRows() {
	return writes.filter((write) => "feature" in write);
}

function autumnError(status: number, body = "") {
	return new AutumnError(`status ${status}`, {
		response: new Response(body, { status }),
		request: new Request("https://api.useautumn.com/v1"),
		body,
	});
}

beforeEach(() => {
	boot = {
		id: "boot_1",
		organizationId: "org_1",
		cloudWorkspaceId: "ws_1",
		vercelSessionId: "sess_1",
		lockSeq: 0,
		lockOpen: true,
		finalizedThrough: new Date(NOW - 10 * MINUTE),
		createdAt: new Date(NOW - 20 * MINUTE),
	};
	session = {
		id: "sess_1",
		memoryMb: 16_384,
		vcpus: 8,
		startedAt: NOW - 20 * MINUTE,
		endedAt: null,
		activeCpuMs: null,
		egressBytes: null,
		crashed: false,
		timedOut: false,
		hitSessionCap: false,
		stopping: false,
	};
	sessionBox = "ws-box";
	renewalAllowed = true;
	remaining = 0;
	restRefused = false;
	restError = null;
	finalizeError = null;
	duringFinalize = () => {};
	trackError = null;
	duringTrack = () => {};
	renewalError = null;
	writes = [];
	autumnCalls = [];
	stopped = [];
	boxRunning = false;
	tornDown = false;
	recordedAsleep = [];
	endedBoots = [];
	creatorId = "user_1";
	delayedSettles = [];
	openBoots = null;
	updateMatches = true;
	onSelect = () => {};
	insertConflicts = false;
	insertError = null;
	usageRowError = null;
	reported = [];
	queuedSettles = [];
	queueError = null;
	listed = [];
	usageEvents = null;
	reservations = new Map();
	wheres = [];
});

describe("attachBootSession", () => {
	test("a boot keeps the box its session runs on", async () => {
		await attachBootSession({ bootId: "boot_1", providerSandboxId: "ws-box" });
		expect(writes[0]).toMatchObject({
			vercelSessionId: "sess_1",
			providerSandboxId: "ws-box",
		});
	});

	test("a closed boot never takes a session", async () => {
		await attachBootSession({ bootId: "boot_1", providerSandboxId: "ws-box" });
		expect(dialect.sqlToQuery(wheres[0] as SQL).sql).toContain(
			'"cloud_workspace_boots"."stopped_at" is null',
		);
	});

	test("a boot another caller already attached to this session stays open", async () => {
		updateMatches = false;
		await attachBootSession({ bootId: "boot_1", providerSandboxId: "ws-box" });
		expect(autumnCalls).toEqual([]);
		expect(writes.some((write) => "stoppedAt" in write)).toBe(false);
	});

	test("a boot that lost its session to another boot is released", async () => {
		updateMatches = false;
		onSelect = () => {
			updateMatches = true;
		};
		boot = { ...boot, vercelSessionId: null };
		await attachBootSession({ bootId: "boot_1", providerSandboxId: "ws-box" });
		expect(autumnCalls.map((call) => call.params)).toMatchObject([
			{ lockId: "boot_1:0", action: "release" },
		]);
		expect(writes.some((write) => "stoppedAt" in write)).toBe(true);
	});
});

describe("releaseBoot", () => {
	const logged: [string, unknown][] = [];
	stub(Sentry.logger, {
		info: (event: string, attributes: unknown) =>
			logged.push([event, attributes]),
	});

	test("a failed start falls back to failed, any other release to released", async () => {
		await releaseBoot("boot_1", "provision_failed");
		await releaseBoot("boot_1", "never_attached");
		expect(
			writes.filter((write) => "endReason" in write).map(endReasonOf),
		).toEqual([
			'coalesce("cloud_workspace_boots"."end_reason", $1) ["failed"]',
			'coalesce("cloud_workspace_boots"."end_reason", $1) ["released"]',
		]);
	});

	test("a release of a lock Autumn no longer has closes it, with no Sentry event", async () => {
		finalizeError = autumnError(404, "Lock not found");
		await releaseBoot("boot_1", "never_attached");
		expect(reported).toEqual([]);
		expect(writes.at(-1)).toMatchObject({ lockOpen: false });
	});

	test("a release Autumn refuses is reported and leaves the lock open, and the next settle releases it", async () => {
		finalizeError = autumnError(503);
		await releaseBoot("boot_1", "never_attached");
		expect(reported).toEqual([finalizeError]);
		expect(writes.some((write) => write.lockOpen === false)).toBe(false);

		finalizeError = null;
		const stoppedAt = new Date(NOW - MINUTE);
		boot = { ...boot, stoppedAt, finalizedThrough: stoppedAt, lockOpen: true };
		autumnCalls = [];
		expect(await settleBoot("boot_1")).toBe("closed");
		expect(
			autumnCalls.filter((call) => call.method === "finalize"),
		).toMatchObject([{ params: { action: "release" } }]);
		expect(writes.at(-1)).toMatchObject({ lockOpen: false });
	});

	test("a reason a stop site wrote first stays, and the log says it", async () => {
		boot = { ...boot, endReason: "archived" };
		await releaseBoot("boot_1", "sandbox_lost");
		expect(endReasonOf(writes.find((write) => "endReason" in write))).toBe(
			'coalesce("cloud_workspace_boots"."end_reason", $1) ["released"]',
		);
		expect(logged.at(-1)).toEqual([
			"boot.released",
			expect.objectContaining({
				"end.reason": "archived",
				"release.cause": "sandbox_lost",
			}),
		]);
	});

	test("a boot a session attached to after the read keeps its lock", async () => {
		boot = { ...boot, vercelSessionId: null };
		duringFinalize = () => {
			throw new Error("finalize ran before the guarded update");
		};
		updateMatches = false;
		await releaseBoot("boot_1", "never_attached", { onlyUnattached: true });
		expect(autumnCalls).toEqual([]);
		expect(writes.some((write) => "lockOpen" in write)).toBe(false);
	});
});

describe("settleBoot", () => {
	test("a running box is billed since the last settle and gets its next lock", async () => {
		expect(await settleBoot("boot_1")).toBe("renewed");
		const finalize = autumnCalls.find((call) => call.method === "finalize");
		expect(finalize?.params).toMatchObject({
			lockId: "boot_1:0",
			action: "confirm",
		});
		expect(
			(finalize?.params as { overrideValue: number }).overrideValue,
		).toBeCloseTo(160, 0);
		expect(
			autumnCalls.find((call) => call.method === "check")?.params,
		).toMatchObject({
			lock: { lockId: "boot_1:1" },
		});
		expect(writes.at(-1)).toMatchObject({ lockSeq: 1, lockOpen: true });
	});

	test("a stopped box is billed to its stop, records its CPU unbilled, and closes", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - 4 * MINUTE,
			activeCpuMs: 3 * MINUTE,
		};
		expect(await settleBoot("boot_1")).toBe("closed");
		expect(
			(
				autumnCalls.find((call) => call.method === "finalize")?.params as {
					overrideValue: number;
				}
			).overrideValue,
		).toBeCloseTo(96, 5);
		expect(
			autumnCalls.find((call) => call.method === "track")?.params,
		).toMatchObject({
			featureId: "active_cpu_minutes",
			value: 3,
			properties: {
				userId: "user_1",
				userName: "Ada Lovelace",
				userEmail: "ada@example.com",
				bootId: "boot_1",
			},
		});
		expect(autumnCalls.some((call) => call.method === "check")).toBe(false);
		expect(writes).toContainEqual(expect.objectContaining({ lockOpen: false }));
		expect(writes.at(-1)).toMatchObject({
			stoppedAt: new Date(NOW - 4 * MINUTE),
		});
	});

	test("failed CPU delivery is retried without billing memory twice", async () => {
		const endedAt = NOW - 4 * MINUTE;
		session = { ...(session as BoxSession), endedAt, activeCpuMs: 3 * MINUTE };
		trackError = autumnError(503);
		await expect(settleBoot("boot_1")).rejects.toThrow("status 503");
		expect(writes.some((write) => "stoppedAt" in write)).toBe(false);
		boot = { ...boot, finalizedThrough: new Date(endedAt), lockOpen: false };
		trackError = null;
		autumnCalls = [];
		expect(await settleBoot("boot_1")).toBe("closed");
		expect(autumnCalls.map((call) => call.method)).toEqual(["track"]);
		expect(autumnCalls[0]?.headers).toEqual({
			"Idempotency-Key": "boot_1:active-cpu",
		});
	});

	test("an already-recorded CPU event closes the boot without retrying forever", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW,
			activeCpuMs: 3 * MINUTE,
		};
		trackError = autumnError(409);
		expect(await settleBoot("boot_1")).toBe("closed");
	});

	test("a box refused its next 30 minutes holds what is left under the same lock and is stopped when that runs out", async () => {
		renewalAllowed = false;
		remaining = 20 * 16;
		expect(await settleBoot("boot_1")).toBe("renewed");
		expect(stopped).toEqual([]);
		const checks = autumnCalls
			.filter((call) => call.method === "check")
			.map((call) => call.params);
		expect(checks).toMatchObject([
			{ requiredBalance: 480, lock: { lockId: "boot_1:1" } },
			{ requiredBalance: 320, lock: { lockId: "boot_1:1" } },
		]);
		expect(checks[1]).not.toHaveProperty("lock.overageBehavior");
		expect(writes).toContainEqual(
			expect.objectContaining({ lockSeq: 1, lockOpen: true }),
		);
		expect(delayedSettles).toEqual([1200]);
	});

	test("a closed boot keeps the reason its stop site wrote, or is unknown", async () => {
		session = { ...(session as BoxSession), endedAt: NOW - MINUTE };
		await settleBoot("boot_1");
		expect(endReasonOf(writes.at(-1))).toBe(
			'coalesce("cloud_workspace_boots"."end_reason", $1) ["unknown"]',
		);
	});

	test("a session Vercel ended at its timeout closes as idle, unless its stop site wrote a reason", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			timedOut: true,
		};
		await settleBoot("boot_1");
		expect(endReasonOf(writes.at(-1))).toBe(
			'coalesce("cloud_workspace_boots"."end_reason", $1) ["idle"]',
		);
	});

	test("a session Vercel ended at the 24h session cap closes as session_limit, over idle only", async () => {
		session = {
			...(session as BoxSession),
			startedAt: NOW - 24 * 60 * MINUTE,
			endedAt: NOW - 5 * MINUTE,
			timedOut: true,
			hitSessionCap: true,
		};
		await settleBoot("boot_1");
		expect(endReasonOf(writes.at(-1))).toBe(
			`case when "cloud_workspace_boots"."end_reason" is null or "cloud_workspace_boots"."end_reason" = 'idle' then 'session_limit' else "cloud_workspace_boots"."end_reason" end []`,
		);
	});

	test("a session still stopping is billed through its stop request but not closed", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			stopping: true,
		};
		expect(await settleBoot("boot_1")).toBe("skipped");
		expect(usageRows()).toMatchObject([{ feature: "box_gb_minutes" }]);
		expect(writes).toContainEqual(
			expect.objectContaining({ finalizedThrough: new Date(NOW - MINUTE) }),
		);
		expect(writes.filter((write) => "stoppedAt" in write)).toEqual([]);
		expect(delayedSettles).toEqual([60]);
	});

	test("a wake replacing the box leaves a session still stopping open, and the queued settle closes it with its CPU", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			stopping: true,
		};
		await settleWorkspaceNow("ws_1", { final: false });
		expect(writes.filter((write) => "stoppedAt" in write)).toEqual([]);
		expect(queuedSettles).toEqual(["boot_1"]);
		session = { ...session, stopping: false, activeCpuMs: 90_000 };
		expect(await settleBoot("boot_1")).toBe("closed");
		expect(writes.at(-1)).toMatchObject({
			stoppedAt: new Date(NOW - MINUTE),
			activeCpuMs: 90_000,
		});
	});

	test("a boot whose workspace moved to a new box is closed from the box it ran on", async () => {
		boot = { ...boot, providerSandboxId: "ws-replaced" };
		sessionBox = "ws-replaced";
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			activeCpuMs: 90_000,
		};
		expect(await settleBoot("boot_1")).toBe("closed");
		expect(writes.at(-1)).toMatchObject({
			stoppedAt: new Date(NOW - MINUTE),
			activeCpuMs: 90_000,
		});
	});

	test("the spend cap stops the box the boot runs on, not the workspace's new one", async () => {
		boot = { ...boot, providerSandboxId: "ws-replaced" };
		sessionBox = "ws-replaced";
		renewalAllowed = false;
		expect(await settleBoot("boot_1")).toBe("stopped");
		expect(stopped).toEqual(["ws-replaced"]);
	});

	test("a session still stopping is billed and closed at once when the caller drops the box", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			stopping: true,
		};
		expect(await settleBoot("boot_1", { final: true })).toBe("closed");
		expect(usageRows()).not.toEqual([]);
		expect(delayedSettles).toEqual([]);
	});

	test("a session Vercel failed or aborted closes as crashed", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE,
			crashed: true,
			timedOut: false,
		};
		await settleBoot("boot_1");
		expect(writes.at(-1)).toMatchObject({ endReason: "crashed" });
	});

	test("a box stopped at the spend cap ends its boot as usage_limit", async () => {
		renewalAllowed = false;
		await settleBoot("boot_1");
		expect(endedBoots).toEqual([
			[
				"ws_1",
				{ sessionId: "session_1", reason: "usage_limit", box: "ws-box" },
			],
		]);
	});

	test.each([
		["nothing is left", 0, false],
		["another box took the rest first", 20 * 16, true],
		[
			"less than a second is left",
			gbMinutes({ ms: 500, memoryMb: 16_384 }),
			false,
		],
	])("a refused box is stopped at once when %s, and recorded asleep for the session it stopped", async (_, left, taken) => {
		renewalAllowed = false;
		remaining = left;
		restRefused = taken;
		expect(await settleBoot("boot_1")).toBe("stopped");
		expect(stopped).toEqual(["ws-box"]);
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "session_1" }]]);
	});

	test("a settle that finds no session to attach yet is queued again", async () => {
		boot = { ...boot, vercelSessionId: null };
		session = null;
		expect(await settleBoot("boot_1")).toBe("skipped");
		expect(queuedSettles).toEqual(["boot_1"]);
		expect(delayedSettles).toEqual([60]);
	});

	test("a lock for the rest that fails is reported, and the box is treated as refused", async () => {
		renewalAllowed = false;
		remaining = 20 * 16;
		restError = new Error("autumn down");
		expect(await settleBoot("boot_1")).toBe("stopped");
		expect(reported).toEqual([restError]);
	});

	test("a settle that attaches the session goes on to settle it, so a box past its hold is stopped", async () => {
		boot = { ...boot, vercelSessionId: null };
		openBoots = [{ ...boot, vercelSessionId: "sess_1" }];
		renewalAllowed = false;
		expect(await settleBoot("boot_1")).toBe("stopped");
		expect(stopped).toEqual(["ws-box"]);
	});

	test("a box holding the last of the balance is stopped at its next settle, not held again", async () => {
		const held = gbMinutes({ ms: 100, memoryMb: 16_384 });
		renewalAllowed = false;
		duringFinalize = () => {
			const last = autumnCalls.at(-1)?.params as { action: string };
			finalizeError =
				last.action === "confirm"
					? autumnError(
							400,
							'{"code":"insufficient_balance","message":"Insufficient balance"}',
						)
					: null;
			if (last.action === "release") remaining += held;
		};
		duringTrack = (value) => {
			remaining = Math.max(0, remaining - value);
		};
		expect(await settleBoot("boot_1")).toBe("stopped");
		expect(
			autumnCalls
				.filter((call) => call.method !== "check")
				.map((call) => [call.method, call.params]),
		).toMatchObject([
			["finalize", { lockId: "boot_1:0", action: "confirm" }],
			["finalize", { lockId: "boot_1:0", action: "release" }],
			["track", { value: expect.closeTo(160, 0), overageBehavior: "overflow" }],
		]);
		expect(stopped).toEqual(["ws-box"]);
		expect(delayedSettles).toEqual([]);
		expect(reported).toEqual([]);
	});

	test("renewals carry the owner and finalization inherits its reservation attribution", async () => {
		await settleBoot("boot_1");
		expect(
			autumnCalls.find((call) => call.method === "check")?.params,
		).toMatchObject({
			properties: { userId: "user_1", bootId: "boot_1", lockSeq: 1 },
		});
		expect(
			autumnCalls.find((call) => call.method === "finalize")?.params,
		).not.toHaveProperty("properties");
	});

	test("minutes a lock can no longer take are tracked once, keyed by that lock", async () => {
		finalizeError = autumnError(400);
		await settleBoot("boot_1");
		const track = autumnCalls.find(
			(call) =>
				call.method === "track" &&
				(call.params as { featureId: string }).featureId === "box_gb_minutes",
		);
		expect(track?.headers).toEqual({
			"Idempotency-Key": `boot_1:0:track:${NOW - 10 * MINUTE}`,
		});
	});

	test("a track Autumn already recorded under that key counts as recorded", async () => {
		finalizeError = autumnError(400);
		trackError = autumnError(409);
		expect(await settleBoot("boot_1")).toBe("renewed");
	});

	test("a track that fails for another reason keeps the boot unsettled", async () => {
		finalizeError = autumnError(400);
		trackError = new Error("network down");
		await expect(settleBoot("boot_1")).rejects.toThrow("network down");
	});

	test("a confirm Autumn already took under that key is not tracked again", async () => {
		finalizeError = autumnError(409);
		expect(await settleBoot("boot_1")).toBe("renewed");
		expect(
			autumnCalls.find((call) => call.method === "finalize")?.headers,
		).toEqual({ "Idempotency-Key": "boot_1:0:confirm" });
		expect(autumnCalls.some((call) => call.method === "track")).toBe(false);
	});

	test("a retried confirm whose lock Autumn already consumed is not tracked again", async () => {
		finalizeError = autumnError(
			400,
			'{"code":"invalid_request","message":"Lock not found for ID: boot_1:0"}',
		);
		expect(await settleBoot("boot_1")).toBe("renewed");
		expect(autumnCalls.some((call) => call.method === "track")).toBe(false);
		expect(usageRows()).toHaveLength(1);
		expect(reported).toEqual([]);
	});

	test("a lock Autumn no longer finds after it could have expired is tracked", async () => {
		boot = { ...boot, finalizedThrough: new Date(NOW - 45 * MINUTE) };
		finalizeError = autumnError(
			400,
			'{"code":"invalid_request","message":"Lock not found for ID: boot_1:0"}',
		);
		await settleBoot("boot_1");
		expect(
			autumnCalls.find((call) => call.method === "track")?.params,
		).toMatchObject({ featureId: "box_gb_minutes" });
	});

	test("a confirm that fails on Autumn's side is retried, not tracked", async () => {
		finalizeError = autumnError(503);
		await expect(settleBoot("boot_1")).rejects.toThrow("status 503");
		expect(autumnCalls.some((call) => call.method === "track")).toBe(false);
	});

	test("a settle whose next lock fails keeps the billed window, so a retry does not confirm it again", async () => {
		renewalError = new Error("autumn down");
		await expect(settleBoot("boot_1")).rejects.toThrow("autumn down");
		expect(writes).toContainEqual(
			expect.objectContaining({
				lockOpen: false,
				finalizedThrough: expect.any(Date),
			}),
		);
	});

	test("each amount Autumn accepts is written as a usage row for its lock and window", async () => {
		await settleBoot("boot_1");
		const [row] = usageRows();
		expect(usageRows()).toHaveLength(1);
		expect(row).toMatchObject({
			bootId: "boot_1",
			lockSeq: 0,
			feature: "box_gb_minutes",
			organizationId: "org_1",
			cloudWorkspaceId: "ws_1",
			userId: "user_1",
			windowFrom: new Date(NOW - 10 * MINUTE),
			sentAt: expect.any(Date),
		});
		const sent = autumnCalls.find((call) => call.method === "finalize")
			?.params as { overrideValue: number };
		expect(row?.amount).toBe(String(sent.overrideValue));
		expect(
			(row?.windowTo as Date).getTime() - (row?.windowFrom as Date).getTime(),
		).toBe((sent.overrideValue / 16) * MINUTE);
	});

	test("a closed boot writes its CPU row and its CPU time and egress on the boot", async () => {
		session = {
			...(session as BoxSession),
			endedAt: NOW - 4 * MINUTE,
			activeCpuMs: 3 * MINUTE,
			egressBytes: 5_000,
		};
		await settleBoot("boot_1");
		expect(
			usageRows().find((row) => row.feature === "active_cpu_minutes"),
		).toMatchObject({
			lockSeq: 0,
			amount: "3",
			windowFrom: new Date(NOW - 20 * MINUTE),
			windowTo: new Date(NOW - 4 * MINUTE),
		});
		expect(writes.at(-1)).toMatchObject({
			activeCpuMs: 3 * MINUTE,
			egressBytes: 5_000,
		});
	});

	test("a usage row for a workspace with no creator has no user, where Autumn has unattributed", async () => {
		creatorId = null;
		await settleBoot("boot_1");
		expect(usageRows()[0]).toMatchObject({ userId: null });
		expect(
			autumnCalls.find((call) => call.method === "check")?.params,
		).toMatchObject({ properties: { userId: "unattributed" } });
	});

	test("an amount Autumn has not accepted writes no usage row", async () => {
		finalizeError = autumnError(503);
		await expect(settleBoot("boot_1")).rejects.toThrow("status 503");
		expect(usageRows()).toEqual([]);
	});

	test("a usage row that fails to write is reported and kept on the boot, and the settle goes on", async () => {
		usageRowError = new Error("db down");
		expect(await settleBoot("boot_1")).toBe("renewed");
		expect(reported).toEqual([usageRowError]);
		expect(autumnCalls.map((call) => call.method)).toEqual([
			"finalize",
			"check",
		]);
		const settled = writes.find((write) => "finalizedThrough" in write);
		const kept = pendingOf(settled);
		expect(kept).toEqual([
			expect.objectContaining({
				bootId: "boot_1",
				feature: "box_gb_minutes",
				amount: String(usageRows()[0]?.amount),
				windowFrom: (usageRows()[0]?.windowFrom as Date).toISOString(),
			}),
		]);
	});

	test("a boot another run is settling is left alone", async () => {
		boot = null;
		expect(await settleBoot("boot_1")).toBe("skipped");
		expect(autumnCalls).toEqual([]);
	});
});

describe("the reconcile queues a settle for every open boot", () => {
	test("each settle is queued now, with no delay, whatever its place in the batch", async () => {
		openBoots = ["boot_1", "boot_2", "boot_3"].map((id) => ({ ...boot, id }));
		expect(
			await reconcileCloudWorkspaceUsage({ billingEnabled: true }),
		).toEqual({ adopted: 0, queued: 3, failed: 0 });
		expect(queuedSettles).toEqual(["boot_1", "boot_2", "boot_3"]);
		expect(delayedSettles).toEqual([0, 0, 0]);
	});

	test("a settle that cannot be queued is counted and reported", async () => {
		openBoots = [{ ...boot, id: "boot_1" }];
		queueError = new Error("queue down");
		expect(
			await reconcileCloudWorkspaceUsage({ billingEnabled: true }),
		).toEqual({ adopted: 0, queued: 0, failed: 1 });
		expect(reported).toContain(queueError);
	});
});

describe("the reconcile writes the usage rows a settle could not", () => {
	const pending = {
		bootId: "boot_1",
		lockSeq: 3,
		feature: "box_gb_minutes",
		organizationId: "org_1",
		cloudWorkspaceId: "ws_1",
		userId: "user_1",
		windowFrom: new Date(NOW - 30 * MINUTE).toISOString(),
		windowTo: new Date(NOW).toISOString(),
		amount: "480",
		sentAt: new Date(NOW).toISOString(),
	};

	test("a kept row is written with its own amount and window, and the list is cleared", async () => {
		boot = { ...boot, pendingUsageEvents: [pending] };
		await reconcileCloudWorkspaceUsage({ billingEnabled: true });
		expect(usageRows()).toEqual([
			{
				...pending,
				windowFrom: new Date(pending.windowFrom),
				windowTo: new Date(pending.windowTo),
				sentAt: new Date(pending.sentAt),
			},
		]);
		expect(writes).toContainEqual({ pendingUsageEvents: null });
		expect(autumnCalls.filter((call) => call.method !== "check")).toEqual([]);
	});

	test("a kept row that still fails to write stays on the boot", async () => {
		boot = { ...boot, pendingUsageEvents: [pending] };
		usageRowError = new Error("db down");
		await reconcileCloudWorkspaceUsage({ billingEnabled: true });
		expect(reported).toEqual([usageRowError]);
		expect(writes).not.toContainEqual({ pendingUsageEvents: null });
	});
});

describe("the reconcile adopts sessions no boot meters", () => {
	stub(billing, { ensureAutumnCustomer: async () => ({ id: "org_1" }) });
	const box = {
		name: "ws-box",
		expiresAt: null,
		sessionId: "sess_C",
		starting: false,
	};
	const resumed = (endedAt: number | null): BoxSession => ({
		id: "sess_C",
		memoryMb: 16_384,
		vcpus: 8,
		startedAt: NOW - 12 * MINUTE,
		endedAt,
		activeCpuMs: null,
		egressBytes: null,
		crashed: false,
		timedOut: false,
		hitSessionCap: false,
		stopping: false,
	});
	const timedOut: BoxSession = {
		id: "sess_1",
		memoryMb: 16_384,
		vcpus: 8,
		startedAt: NOW - 72 * MINUTE,
		endedAt: NOW - 12 * MINUTE - 1_000,
		activeCpuMs: null,
		egressBytes: null,
		crashed: false,
		timedOut: false,
		hitSessionCap: false,
		stopping: false,
	};
	const reconcile = () =>
		reconcileCloudWorkspaceUsage({ active: [box], billingEnabled: true });
	const adoptedBoot = () =>
		writes.find((write) => write.vercelSessionId === "sess_C");

	test("a session resumed after a timeout stop is adopted in the same run, though the stopped session's boot is still open", async () => {
		listed = [resumed(NOW - 2 * MINUTE), timedOut];
		expect((await reconcile()).adopted).toBe(1);
		expect(adoptedBoot()).toMatchObject({
			cloudWorkspaceId: "ws_1",
			startedAt: new Date(NOW - 12 * MINUTE),
			memoryMb: 16_384,
			lockOpen: false,
		});
		expect(adoptedBoot()).not.toHaveProperty("finalizedThrough");
		expect(autumnCalls.some((call) => call.method === "check")).toBe(false);
		expect(stopped).toEqual([]);
	});

	test("a running unmetered session takes a lock and is billed from its start, not from the adopt", async () => {
		listed = [resumed(null), timedOut];
		expect((await reconcile()).adopted).toBe(1);
		expect(adoptedBoot()).toMatchObject({
			startedAt: new Date(NOW - 12 * MINUTE),
		});
		expect(adoptedBoot()).not.toHaveProperty("finalizedThrough");
		expect(
			autumnCalls.find((call) => call.method === "check")?.params,
		).toMatchObject({
			lock: { lockId: `${adoptedBoot()?.id}:0` },
		});
		expect(adoptedBoot()).toMatchObject({ lockOpen: true });
	});

	test("a session that already has a boot is not adopted again", async () => {
		boot = { ...boot, vercelSessionId: "sess_C" };
		listed = [resumed(null)];
		expect((await reconcile()).adopted).toBe(0);
		expect(adoptedBoot()).toBeUndefined();
	});

	test("a session another caller attached meanwhile is left to that boot, and the lock taken for it is released", async () => {
		insertConflicts = true;
		listed = [resumed(null), timedOut];
		expect((await reconcile()).adopted).toBe(0);
		const lockId = (
			autumnCalls.find((call) => call.method === "check")?.params as {
				lock: { lockId: string };
			}
		).lock.lockId;
		expect(
			autumnCalls.find((call) => call.method === "finalize")?.params,
		).toEqual({ lockId, action: "release" });
	});

	test("a lock taken for an adopt whose insert fails is released", async () => {
		insertError = new Error("db down");
		listed = [resumed(null), timedOut];
		expect((await reconcile()).adopted).toBe(0);
		expect(
			autumnCalls.find((call) => call.method === "finalize")?.params,
		).toMatchObject({ action: "release" });
	});

	test("the run's settles are queued before the adopt, and an adopted boot queues its own", async () => {
		listed = [resumed(NOW - 2 * MINUTE), timedOut];
		await reconcile();
		const adoptedId = adoptedBoot()?.id;
		if (typeof adoptedId !== "string") throw new Error("no adopted boot");
		expect(queuedSettles).toEqual(["boot_1", adoptedId]);
	});

	test("a refused running session is stopped and recorded asleep, and its minutes stay on the boot", async () => {
		renewalAllowed = false;
		listed = [resumed(null), timedOut];
		expect((await reconcile()).adopted).toBe(1);
		expect(adoptedBoot()).toBeDefined();
		expect(stopped).toEqual(["ws-box"]);
		expect(recordedAsleep).toEqual([["ws_1", { sessionId: "session_1" }]]);
		expect(adoptedBoot()).toMatchObject({ lockOpen: false });
	});

	test("an adopted boot records that the reconcile opened it", async () => {
		listed = [resumed(null)];
		await reconcile();
		expect(adoptedBoot()).toMatchObject({ origin: "adopt" });
	});

	test("a refused running session ends its adopted boot as usage_limit", async () => {
		renewalAllowed = false;
		listed = [resumed(null)];
		await reconcile();
		expect(endedBoots).toEqual([
			[
				"ws_1",
				{ sessionId: "session_1", reason: "usage_limit", box: "ws-box" },
			],
		]);
	});

	test("the newest session is left to an open boot that has not attached yet", async () => {
		boot = { ...boot, vercelSessionId: null };
		listed = [resumed(null), timedOut];
		expect((await reconcile()).adopted).toBe(1);
		expect(adoptedBoot()).toBeUndefined();
		expect(writes).toContainEqual(
			expect.objectContaining({ vercelSessionId: "sess_1" }),
		);
	});
});

describe("Autumn attribution and Vercel runtime parity", () => {
	stub(billing, { ensureAutumnCustomer: async () => ({ id: "org_1" }) });

	async function reserve(userId: string | null = "user_1") {
		usageEvents = [];
		const { bootId } = await authorizeBoot(
			{
				organizationId: "org_1",
				cloudWorkspaceId: "ws_1",
				createdByUserId: userId,
				memoryMb: 16_384,
				vcpus: 8,
				origin: "wake",
				traceId: "trace_1",
			},
			{ billingEnabled: true },
		);
		if (!bootId) throw new Error("Missing authorized boot");
		boot = { ...boot, id: bootId, finalizedThrough: null };
		return bootId;
	}

	function userTotal(featureId: string, userId = "user_1") {
		return (usageEvents ?? [])
			.filter(
				(event) =>
					event.featureId === featureId && event.properties.userId === userId,
			)
			.reduce((sum, event) => sum + event.value, 0);
	}

	test("settled per-user GB-minutes exactly equal the provider session duration", async () => {
		const bootId = await reserve();
		session = {
			...(session as BoxSession),
			endedAt: NOW,
			activeCpuMs: 2 * MINUTE,
		};
		expect(await settleBoot(bootId)).toBe("closed");
		const expected = gbMinutes({
			ms: NOW - session.startedAt,
			memoryMb: session.memoryMb,
		});
		expect(userTotal("box_gb_minutes")).toBe(expected);
		expect(userTotal("active_cpu_minutes")).toBe(2);
		expect(
			usageEvents
				?.filter((event) => event.featureId === "box_gb_minutes")
				.map((event) => event.value),
		).toEqual([480, expected - 480]);
		expect(autumnCalls.filter((call) => call.method === "track")).toHaveLength(
			1,
		);
	});

	test("a running counter contains finalized runtime plus the next reservation", async () => {
		const bootId = await reserve();
		await settleBoot(bootId);
		const confirmed = (
			autumnCalls.find((call) => call.method === "finalize")?.params as {
				overrideValue: number;
			}
		).overrideValue;
		expect(userTotal("box_gb_minutes")).toBeCloseTo(confirmed + 480, 6);
		expect(reservations.size).toBe(1);
	});

	test("a release refunds the same user instead of leaving a negative user-only total", async () => {
		const bootId = await reserve();
		await releaseBoot(bootId, "provision_failed");
		expect(userTotal("box_gb_minutes")).toBe(0);
		expect(reservations.size).toBe(0);
	});

	test("a reservation names its user so the usage chart can group by name or email", async () => {
		await reserve();
		expect(usageEvents?.[0]?.properties).toMatchObject({
			userId: "user_1",
			userName: "Ada Lovelace",
			userEmail: "ada@example.com",
		});
	});

	test("a workspace without a creator has an explicit unattributed bucket", async () => {
		await reserve(null);
		expect(userTotal("box_gb_minutes", "unattributed")).toBe(480);
		expect(usageEvents?.[0]?.properties).not.toHaveProperty("userEmail");
	});

	test("a boot records who created it", async () => {
		await reserve();
		expect(writes[0]).toMatchObject({ createdByUserId: "user_1" });
	});

	test("a boot records the call that authorized it", async () => {
		await reserve();
		expect(writes[0]).toMatchObject({ origin: "wake" });
	});
});

describe("the last minutes of a balance", () => {
	stub(billing, { ensureAutumnCustomer: async () => ({ id: "org_1" }) });

	test("with 20 minutes left a box may start, holds the 20 minutes under its first lock, and is stopped at their end", async () => {
		renewalAllowed = false;
		remaining = 20 * 16;
		await assertMayBoot("org_1", 8);
		const { bootId } = await authorizeBoot(
			{
				organizationId: "org_1",
				cloudWorkspaceId: "ws_1",
				createdByUserId: "user_1",
				memoryMb: 16_384,
				vcpus: 8,
				origin: "wake",
				traceId: "trace_1",
			},
			{ billingEnabled: true },
		);
		expect(
			autumnCalls
				.filter(
					(call) =>
						call.method === "check" && "lock" in (call.params as object),
				)
				.map((call) => call.params),
		).toMatchObject([
			{ requiredBalance: 480, lock: { lockId: `${bootId}:0` } },
			{ requiredBalance: 320, lock: { lockId: `${bootId}:0` } },
		]);
		expect(writes[0]).toMatchObject({ id: bootId, lockOpen: true });
		expect(delayedSettles).toEqual([1200]);
	});
});

describe("settleOrganizationNow", () => {
	test("the boxes of a purged account end their boots as archived", async () => {
		boot = { ...boot, providerSandboxId: "ws-box" };
		await settleOrganizationNow("org_1");
		expect(endedBoots).toEqual([
			["ws_1", { sessionId: "session_1", reason: "archived", box: "ws-box" }],
		]);
	});
});

describe("meter", () => {
	test("usage is GB-minutes: minutes the box was up times its memory in GB", () => {
		expect(gbMinutes({ ms: 60_000, memoryMb: 16_384 })).toBe(16);
		expect(gbMinutes({ ms: 30_000, memoryMb: 2_048 })).toBe(1);
		expect(gbMinutes({ ms: -5_000, memoryMb: 16_384 })).toBe(0);
	});

	test("each lock of a boot has its own id, so a retry reuses the same one", () => {
		expect(lockIdFor("boot_1", 0)).toBe("boot_1:0");
		expect(lockIdFor("boot_1", 3)).toBe("boot_1:3");
	});

	test("a free org is told cloud needs a paid plan; a paid org at its cap is told it hit its limit", () => {
		expect(refusalFor({ allowed: true, balance: null })).toBeNull();
		expect(refusalFor({ allowed: false, balance: null })).toBe(
			"cloudNeedsPaidPlan",
		);
		expect(refusalFor({ allowed: false, balance: { remaining: 0 } })).toBe(
			"usageLimitReached",
		);
	});

	test("a session that ended without a stop time ends at its last update", () => {
		expect(sessionEndedAt({ status: "running", updatedAt: 9 })).toBeNull();
		expect(
			sessionEndedAt({ status: "stopped", stoppedAt: 5, updatedAt: 9 }),
		).toBe(5);
		expect(
			sessionEndedAt({ status: "stopping", requestedStopAt: 4, updatedAt: 9 }),
		).toBe(4);
		expect(sessionEndedAt({ status: "aborted", updatedAt: 9 })).toBe(9);
	});
});

describe("the usage limit refusal", () => {
	let pack: { gbMinutes: number; price: number } | null = null;
	let resetsAt: string | null = null;
	stub(billing, {
		ensureAutumnCustomer: async () => ({ id: "org_1" }),
		organizationBilling: async () => ({ cloudUsage: { pack, resetsAt } }),
	});
	const start = () =>
		authorizeBoot(
			{
				organizationId: "org_1",
				cloudWorkspaceId: "ws_1",
				createdByUserId: null,
				memoryMb: 16_384,
				vcpus: 8,
				origin: "create",
				traceId: "trace_1",
			},
			{ billingEnabled: true },
		);

	test.each([
		[
			"a plan that sells GB-hours, none bought yet",
			{ gbMinutes: 60, price: 0.06 },
			"buy",
		],
		["a plan with no pack", null, "upgrade"],
	])("%s: the next step is to %s", async (_, plan, next) => {
		pack = plan;
		renewalAllowed = false;
		const error = (await start().catch((caught: unknown) => caught)) as {
			code: string;
			cause: { i18nKey: string; i18nParams: unknown };
		};
		expect(error.code).toBe("FORBIDDEN");
		expect(error.cause.i18nKey).toBe(
			"serverError.cloudWorkspace.usageLimitReached",
		);
		expect(error.cause.i18nParams).toEqual({ next });
	});

	test("it says when the allowance resets", async () => {
		pack = null;
		resetsAt = "2026-12-19T22:52:33.000Z";
		renewalAllowed = false;
		const error = (await start().catch((caught: unknown) => caught)) as {
			cause: { i18nParams: unknown };
		};
		resetsAt = null;
		expect(error.cause.i18nParams).toEqual({
			next: "upgrade",
			resetsAt: "2026-12-19T22:52:33.000Z",
		});
	});
});

describe("with BILLING_PROVIDER=stripe", () => {
	test("boxes start, wake and reconcile without asking Autumn", async () => {
		await assertMayBoot("org_1", 4);
		expect(
			await authorizeBoot({
				organizationId: "org_1",
				cloudWorkspaceId: "ws_1",
				createdByUserId: "user_1",
				memoryMb: 16_384,
				vcpus: 8,
				origin: "create",
				traceId: "trace_1",
			}),
		).toEqual({ bootId: null });
		expect(await reconcileCloudWorkspaceUsage()).toEqual({
			adopted: 0,
			queued: 0,
			failed: 0,
		});
		expect(autumnCalls).toEqual([]);
	});
});

describe("retireWorkspace", () => {
	test("a running box is stopped on one pass and closed from its stopped session on the next", async () => {
		boxRunning = true;
		const row = {
			id: "ws_1",
			organizationId: "org_1",
			providerSandboxId: "ws-box",
			workspaceDrive: null,
			status: "archived" as const,
		};

		expect(await retireWorkspace(row, NOW)).toBe(false);
		expect(endedBoots).toEqual([
			["ws_1", { sessionId: "session_1", reason: "archived" }],
		]);
		expect(writes.some((write) => "stoppedAt" in write)).toBe(false);
		expect(tornDown).toBe(false);

		session = {
			...(session as BoxSession),
			endedAt: NOW - MINUTE + 5_000,
			activeCpuMs: 3 * MINUTE,
			egressBytes: 4096,
		};
		expect(await retireWorkspace(row, NOW)).toBe(true);
		expect(tornDown).toBe(true);
		expect(writes.filter((write) => "stoppedAt" in write)).toEqual([
			expect.objectContaining({
				stoppedAt: new Date(NOW - MINUTE + 5_000),
				activeCpuMs: 3 * MINUTE,
				egressBytes: 4096,
			}),
		]);
	});
});
