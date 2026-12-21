import { beforeEach, describe, expect, spyOn, test } from "bun:test";
import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaceBoots } from "@superset/db/schema";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as realtime from "../../lib/realtime";
import * as sandbox from "../../lib/sandbox";
import * as jobs from "./jobs";
import * as meter from "./meter";
import {
	markAwake,
	recordSandboxAwake,
	syncSandboxExpiries,
	watchSandboxExpiry,
} from "./sandbox-expiry";
import { recordBootEnd, recordSandboxAsleep } from "./sandbox-sleep";

const NOW = Date.now();
const MINUTE = 60_000;
const dialect = new PgDialect();

let storedExpiry: Date | null;
let storedStatus: string;
let storedSession: string | null;
let storedBox: string;
let describedSessionId: string | null | undefined;
let onDescribe: () => void;
let onIdleStop: () => { sessionId: string | null } | null;
let liveExpiry: Date | null;
let liveStarting: boolean;
let calls: string[];
let watches: { delaySeconds?: number; deduplicationId?: string }[];
let writeError: Error | null;
let endedBoots: { id: string; startedAt: Date }[];
let writes: {
	set: Record<string, unknown>;
	where: string;
	params: unknown[];
}[];

stub(db.query.cloudWorkspaces, {
	findFirst: async () => ({
		organizationId: "org_1",
		providerSandboxId: "ws-box",
		sandboxExpiresAt: storedExpiry,
		sandboxSessionId: storedSession,
	}),
});
stub(db, {
	update: (table: unknown) => ({
		set: (values: Record<string, unknown>) => ({
			where: (where: SQL) => {
				const rendered = dialect.sqlToQuery(where);
				writes.push({
					set: values,
					where: rendered.sql,
					params: rendered.params,
				});
				return Object.assign(Promise.resolve(), {
					returning: async () => {
						if (table === cloudWorkspaceBoots) return endedBoots;
						if (writeError) throw writeError;
						const boxGuard = rendered.sql.match(
							/"provider_sandbox_id" = \$(\d+)/,
						);
						if (
							boxGuard &&
							rendered.params[Number(boxGuard[1]) - 1] !== storedBox
						) {
							return [];
						}
						const guard = rendered.sql.match(/"sandbox_session_id" = \$(\d+)/);
						const guarded = guard
							? rendered.params[Number(guard[1]) - 1]
							: null;
						if (guard && storedSession !== null && guarded !== storedSession) {
							return [];
						}
						storedStatus = (values.status as string) ?? storedStatus;
						if (typeof values.sandboxSessionId === "string") {
							storedSession = values.sandboxSessionId;
						}
						if (values.sandboxExpiresAt instanceof Date) {
							storedExpiry = values.sandboxExpiresAt;
						}
						return [{ organizationId: "org_1" }];
					},
				});
			},
		}),
	}),
	select: () => ({
		from: () => ({
			where: async () => [
				{
					id: "ws_1",
					organizationId: "org_1",
					providerSandboxId: "ws-box",
					sandboxExpiresAt: storedExpiry,
					box: storedBox,
				},
			],
		}),
	}),
});
stub(sandbox, {
	describeSandbox: async () => {
		calls.push("describe");
		onDescribe();
		return {
			hostTarget: "https://box",
			vcpus: 2,
			session: {
				state: liveExpiry ? "running" : liveStarting ? "starting" : "stopped",
				id:
					describedSessionId !== undefined
						? describedSessionId
						: liveExpiry
							? "session_2"
							: "session_1",
				endsAt: liveExpiry,
			},
		};
	},
	stopIdleSandbox: async () => {
		calls.push("idle stop");
		return onIdleStop();
	},
});
stub(realtime, { nudge: () => calls.push("nudge") });
stub(meter, {
	queueSettleWorkspace: async () => {
		calls.push("settle");
	},
});
stub(jobs, {
	publishCloudWorkspaceJob: async (job: (typeof watches)[number]) => {
		watches.push(job);
	},
});

beforeEach(() => {
	calls = [];
	watches = [];
	writes = [];
	liveExpiry = null;
	liveStarting = false;
	storedStatus = "awake";
	storedSession = "session_1";
	storedBox = "ws-box";
	describedSessionId = undefined;
	onDescribe = () => {};
	onIdleStop = () => {
		liveExpiry = null;
		return { sessionId: "session_2" };
	};
	writeError = null;
	endedBoots = [];
});

function expectAsleepGuardedBy(sessionId: string) {
	const asleep = writes.find((write) => write.set.status === "asleep");
	expect(asleep?.set.status).toBe("asleep");
	expect(asleep?.where).toContain('"sandbox_session_id" = $');
	expect(asleep?.params).toContain(sessionId);
}

describe("watchSandboxExpiry", () => {
	test("follows an extension without asking the provider", async () => {
		storedExpiry = new Date(NOW + 30 * MINUTE);
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"rewatched",
		);
		expect(calls).toEqual([]);
		expect(watches).toHaveLength(1);
		expect(watches[0]?.deduplicationId).toBe(`ws_1-${storedExpiry.getTime()}`);
		expect(watches[0]?.deduplicationId).not.toContain(":");
	});

	test("a confirmed stop marks the row asleep, tells clients and settles the meter", async () => {
		storedExpiry = new Date(NOW - 5_000);
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"asleep",
		);
		expect(storedStatus).toBe("asleep");
		expectAsleepGuardedBy("session_1");
		expect(calls).toEqual(["describe", "nudge", "settle"]);
		expect(watches).toEqual([]);
	});

	test("a confirmed stop ends the open boot of the stopped session as idle, unless a stop site already said why", async () => {
		storedExpiry = new Date(NOW - 5_000);
		await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" });
		const ended = writes.findIndex((write) => "endReason" in write.set);
		expect(writes[ended]?.set).toEqual({ endReason: "idle" });
		expect(ended).toBeLessThan(
			writes.findIndex((write) => write.set.status === "asleep"),
		);
		expect(writes[ended]?.where).toContain('"stopped_at" is null');
		expect(writes[ended]?.where).toContain('"end_reason" is null');
		expect(writes[ended]?.params).toContain("session_1");
	});

	test("a box still running past its recorded expiry goes through recordSandboxAwake", async () => {
		storedExpiry = new Date(NOW - 5_000);
		liveExpiry = new Date(NOW + 20 * MINUTE);
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"rewatched",
		);
		expect(storedExpiry).toEqual(liveExpiry);
		expect(storedStatus).toBe("awake");
		expect(writes[0]?.set.sandboxSessionId).toBe("session_2");
		expect(calls).toEqual(["describe", "nudge"]);
		expect(new Set(watches.map((watch) => watch.deduplicationId))).toEqual(
			new Set([`ws_1-${liveExpiry.getTime()}`]),
		);
	});

	test("fires at the idle stop, before Vercel's own timeout", async () => {
		storedExpiry = new Date(NOW + 30 * MINUTE);
		await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" });
		const idleStopInS =
			(sandbox.idleStopAt(storedExpiry).getTime() - NOW) / 1000;
		expect(watches[0]?.delaySeconds).toBeGreaterThan(idleStopInS);
		expect(watches[0]?.delaySeconds).toBeLessThan(idleStopInS + 10);
	});

	test("a box running past its idle stop is stopped here, recorded idle, settled, and watched once more", async () => {
		storedExpiry = new Date(NOW + MINUTE);
		storedSession = "session_2";
		liveExpiry = storedExpiry;
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"asleep",
		);
		expect(calls).toEqual(["describe", "idle stop", "nudge", "settle"]);
		expect(writes.find((write) => "endReason" in write.set)?.set).toEqual({
			endReason: "idle",
		});
		expectAsleepGuardedBy("session_2");
		expect(watches).toMatchObject([
			{
				delaySeconds: 5,
				deduplicationId: expect.stringMatching(/^ws_1-confirm-\d+$/),
			},
		]);
	});

	test("a box extended while it was being quiesced stays awake, and the watch follows it", async () => {
		storedExpiry = new Date(NOW + MINUTE);
		liveExpiry = storedExpiry;
		onIdleStop = () => {
			liveExpiry = new Date(NOW + 20 * MINUTE);
			return null;
		};
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"rewatched",
		);
		expect(storedStatus).toBe("awake");
		expect(watches.map((watch) => watch.deduplicationId)).toContain(
			`ws_1-${NOW + 20 * MINUTE}`,
		);
	});

	test("a session a failed wake left starting is watched again, not ended or recorded asleep", async () => {
		storedStatus = "asleep";
		storedExpiry = new Date(NOW - 5_000);
		liveStarting = true;
		describedSessionId = "session_2";
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"rewatched",
		);
		expect(writes).toEqual([]);
		expect(watches).toHaveLength(1);
		expect(watches[0]?.deduplicationId).toContain("ws_1-confirm-");
	});

	test("a session still starting long after the idle stop is left to the reconcile", async () => {
		storedStatus = "asleep";
		storedExpiry = new Date(NOW - 10 * MINUTE);
		liveStarting = true;
		describedSessionId = "session_2";
		expect(await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" })).toBe(
			"skipped",
		);
		expect(writes).toEqual([]);
		expect(watches).toEqual([]);
	});

	test("a failed sleep write is reported, not thrown into the box operation it follows; a wake's own record throws it", async () => {
		writeError = new Error("db down");
		const session = {
			expiresAt: new Date(NOW + 60 * MINUTE),
			sessionId: "session_1",
		};
		await expect(recordSandboxAwake("ws_1", session)).resolves.toBeUndefined();
		await expect(markAwake("ws_1", session, "ws-box")).rejects.toThrow(
			"db down",
		);
		expect(watches).toEqual([]);
	});
});

test("a wake records only while the row names the box it resumed", async () => {
	const session = { expiresAt: new Date(NOW + MINUTE), sessionId: "session_2" };
	storedStatus = "asleep";
	storedBox = "ws-drive";
	expect(await markAwake("ws_1", session, "ws-box")).toBe("moved");
	expect([storedStatus, watches.length]).toEqual(["asleep", 0]);
	storedBox = "ws-box";
	expect(await markAwake("ws_1", session, "ws-box")).toBe("recorded");
	expect(storedStatus).toBe("awake");
});

describe("recordBootEnd", () => {
	test("with no stopped session it ends every open boot of the workspace", async () => {
		await recordBootEnd(
			{ cloudWorkspaceId: "ws_1", organizationId: "org_1" },
			{ sessionId: null, reason: "archived" },
		);
		expect(writes).toHaveLength(1);
		expect(writes[0]?.set).toEqual({ endReason: "archived" });
		expect(writes[0]?.where).not.toContain("vercel_session_id");
		expect(writes[0]?.params).toEqual(["ws_1"]);
	});

	test("each boot it ends is logged with the reason and its age", async () => {
		const logged: unknown[][] = [];
		const info = spyOn(Sentry.logger, "info").mockImplementation(
			(...args: unknown[]) => {
				logged.push(args);
			},
		);
		endedBoots = [{ id: "boot_1", startedAt: new Date(Date.now() - MINUTE) }];
		try {
			await recordBootEnd(
				{ cloudWorkspaceId: "ws_1", organizationId: "org_1" },
				{ sessionId: "session_1", reason: "idle" },
			);
		} finally {
			info.mockRestore();
		}
		expect(logged).toEqual([
			[
				"boot.stopped",
				expect.objectContaining({
					"boot.id": "boot_1",
					"end.reason": "idle",
					"boot.age_ms": expect.any(Number),
				}),
			],
		]);
	});
});

describe("a stale record never marks a running box asleep", () => {
	test("our stop writes asleep only while the row still records the session it stopped", async () => {
		await recordSandboxAsleep("ws_1", {
			sessionId: "session_1",
			box: "ws-box",
		});
		expectAsleepGuardedBy("session_1");
	});

	test("a wake between the watch's read and its write keeps the row awake when Vercel gives no session id", async () => {
		storedExpiry = new Date(NOW - 5_000);
		describedSessionId = null;
		onDescribe = () => {
			storedSession = "session_2";
			storedStatus = "awake";
		};
		await watchSandboxExpiry({ cloudWorkspaceId: "ws_1" });
		expect(storedStatus).toBe("awake");
		expect(storedSession).toBe("session_2");
	});

	test("the reconcile skips a stopped listing that carries no session id", async () => {
		await syncSandboxExpiries([
			{ name: "ws-box", expiresAt: null, sessionId: null, starting: false },
		]);
		expect(writes).toEqual([]);
	});

	test("the reconcile labels a stop past the recorded expiry idle, and one before it not at all", async () => {
		const endReasons = () =>
			writes.filter((write) => "endReason" in write.set).map((w) => w.set);
		storedExpiry = new Date(NOW + 10 * MINUTE);
		await syncSandboxExpiries([
			{
				name: "ws-box",
				expiresAt: null,
				sessionId: "session_1",
				starting: false,
			},
		]);
		expect(endReasons()).toEqual([]);
		storedExpiry = new Date(NOW - MINUTE);
		await syncSandboxExpiries([
			{
				name: "ws-box",
				expiresAt: null,
				sessionId: "session_1",
				starting: false,
			},
		]);
		expect(endReasons()).toEqual([{ endReason: "idle" }]);
	});

	test("the reconcile records nothing for a listed session that is still starting", async () => {
		storedExpiry = new Date(NOW - MINUTE);
		await syncSandboxExpiries([
			{
				name: "ws-box",
				expiresAt: null,
				sessionId: "session_2",
				starting: true,
			},
		]);
		expect(writes).toEqual([]);
	});

	test("the reconcile writes asleep only while the row still records the listed session", async () => {
		await syncSandboxExpiries([
			{
				name: "ws-box",
				expiresAt: null,
				sessionId: "session_listed",
				starting: false,
			},
		]);
		expectAsleepGuardedBy("session_listed");
	});

	test("an awake report flips an asleep row only for a new session", async () => {
		await recordSandboxAwake("ws_1", {
			expiresAt: new Date(NOW + 60 * MINUTE),
			sessionId: "session_1",
		});
		const sameSessionBranch = writes[0]?.where.match(
			/"sandbox_session_id" is distinct from \$(\d+) or \("cloud_workspaces"\."status" = \$(\d+)/,
		);
		expect(writes[0]?.params[Number(sameSessionBranch?.[1]) - 1]).toBe(
			"session_1",
		);
		expect(writes[0]?.params[Number(sameSessionBranch?.[2]) - 1]).toBe("awake");
	});
});
