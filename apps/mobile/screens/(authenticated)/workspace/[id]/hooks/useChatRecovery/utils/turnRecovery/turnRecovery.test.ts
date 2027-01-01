import { expect, test } from "bun:test";
import {
	continuePrompt,
	emptySnapshot,
	type SessionSnapshot,
	type StoredItem,
} from "@superset/chat/core";
import { TURN_FAILURE_KINDS, type Turn } from "@superset/chat/protocol";
import {
	latestFailure,
	latestTurn,
	loginCommand,
	recoveryPrompt,
	restartAgent,
} from "./turnRecovery";

const failed: Turn = {
	id: "turn",
	status: "failed",
	startedAtMs: 1,
	error: { message: "Authentication required" },
};

function failureKind(turn: Turn) {
	return latestFailure({
		...emptySnapshot(),
		session: { harness: "codex-acp", status: "idle" },
		turns: new Map([[turn.id, turn]]),
	})?.kind;
}

test("older hosts can ask for sign-in without an error kind", () => {
	expect(failureKind(failed)).toBe("auth");
	expect(
		failureKind({
			...failed,
			error: { kind: "unknown", message: "Authentication required" },
		}),
	).toBe("auth");
	expect(
		failureKind({
			...failed,
			error: { message: "Authentication server unreachable" },
		}),
	).toBe("unknown");
});

test("structured failures take precedence over the provider text", () => {
	for (const kind of TURN_FAILURE_KINDS) {
		if (kind === "unknown") continue;
		expect(
			failureKind({
				...failed,
				error: { kind, message: "Authentication required" },
			}),
		).toBe(kind);
	}
});

test("a user stop does not offer recovery, but a host shutdown does", () => {
	const stopped = { ...failed, status: "interrupted" as const };
	expect(failureKind(stopped)).toBeUndefined();
	expect(
		failureKind({
			...stopped,
			error: { kind: "host_stopped", message: "Shutdown" },
		}),
	).toBe("host_stopped");
});

test("Codex signs in by device code under the agent's own profile", () => {
	const login = "CODEX_HOME='/h/it'\\''s' codex login";
	expect(loginCommand("codex-acp", login)).toBe(`${login} --device-auth`);
	expect(loginCommand("codex-acp")).toBe("codex login --device-auth");
	const claude = "CLAUDE_CONFIG_DIR='/h/my work' claude auth login";
	expect(loginCommand("claude-acp", claude)).toBe(claude);
});

test("Grok signs in by device code under the agent's own profile", () => {
	const login = "GROK_HOME='/h/it'\\''s work' grok login";
	expect(loginCommand("grok-acp", login)).toBe(`${login} --device-auth`);
	expect(loginCommand("grok-acp", `${login} --device-auth`)).toBe(
		`${login} --device-auth`,
	);
	expect(loginCommand("grok-acp")).toBe("grok login --device-auth");
});

test("an unexpected host command only opens a shell", () => {
	expect(loginCommand("grok-acp", "grok login; echo other")).toBeUndefined();
	expect(loginCommand("codex-acp", "codex login; echo other")).toBeUndefined();
	expect(
		loginCommand("codex-acp", "CODEX_HOME='x' echo 'y' codex login"),
	).toBeUndefined();
	expect(
		loginCommand("codex-acp", "CODEX_HOME='/tmp/\t' codex login"),
	).toBeUndefined();
	expect(loginCommand("claude-acp", "codex login")).toBeUndefined();
	expect(loginCommand("pi-acp", "custom login")).toBeUndefined();
});

const content = [
	{ type: "text" as const, text: "Check the remote" },
	{
		type: "attachment" as const,
		attachmentId: "a",
		name: "file",
		mimeType: "text/plain",
	},
];
const items = new Map<string, StoredItem>([
	[
		"u",
		{
			turnId: "turn",
			item: { kind: "user_message", id: "u", content, startedAtMs: 1 },
		},
	],
]);
const snapshot: SessionSnapshot = {
	...emptySnapshot(),
	items,
	turns: new Map([["turn", failed]]),
	session: { status: "idle", harness: "codex-acp" },
	cursor: { epoch: "e", seq: 3 },
};

test("an older failure stays historical even when history arrives out of order", () => {
	const done: Turn = { id: "new", status: "completed", startedAtMs: 2 };
	expect(
		latestFailure({
			...snapshot,
			turns: new Map([
				[done.id, done],
				[failed.id, failed],
			]),
		}),
	).toBeUndefined();
});

test("a paused queue, active limit or running agent owns recovery", () => {
	expect(latestFailure(snapshot)?.kind).toBe("auth");
	for (const state of [
		{ queuePaused: true },
		{ usageLimit: { hitAtMs: 1 } },
		{ status: "running" as const },
	]) {
		expect(
			latestFailure({
				...snapshot,
				session: { harness: "codex-acp", status: "idle", ...state },
			}),
		).toBeUndefined();
	}
});

test("an unanswered prompt retains its attachment, even with an error notice", () => {
	const copy = new Map(items);
	copy.set("notice", {
		turnId: "turn",
		item: {
			kind: "notice",
			id: "notice",
			noticeKind: "error",
			text: "Authentication required",
			startedAtMs: 2,
		},
	});
	expect(recoveryPrompt({ ...snapshot, items: copy }, "turn")).toEqual(content);
});

test("a partial response or different turn never replays the original instructions", () => {
	const copy = new Map(items);
	copy.set("reply", {
		turnId: "turn",
		item: {
			kind: "agent_message",
			id: "reply",
			text: "Working",
			startedAtMs: 2,
		},
	});
	const resume = continuePrompt();
	expect(recoveryPrompt({ ...snapshot, items: copy }, "turn")).toEqual(resume);
	expect(recoveryPrompt(snapshot, "different")).toEqual(resume);
});

function restart(
	harnessSessionId: string | null,
	seq = 3,
	outcome:
		| "idle"
		| "dead"
		| "other"
		| "reject"
		| "disconnect"
		| "silent"
		| "changed" = "idle",
	original: "dead" | "idle" = "idle",
) {
	let started = false;
	let reads = 0;
	const calls: unknown[] = [];
	const result = restartAgent({
		startupTimeoutMs: 0,
		content,
		sessionId: "old",
		workspaceId: "workspace",
		commandId: "command",
		snapshot: {
			...snapshot,
			session: { harness: "codex-acp", status: original },
		},
		clientFor: (sessionId) => ({
			subscribe({ onEnvelope, onStatusChange }) {
				started = true;
				if (outcome === "disconnect") onStatusChange?.("closed");
				else if (outcome !== "silent")
					onEnvelope({
						v: 1,
						ts: 1,
						sessionId,
						cursor: { epoch: "new", seq: 2 },
						event: {
							type: "session",
							session: {
								harness: "codex-acp",
								status: outcome === "dead" ? "dead" : "idle",
							},
						},
					});
				return {
					close: () => {
						if (outcome === "silent") calls.push("unsubscribed");
					},
					cursor: () => null,
				};
			},
		}),
		transport: {
			getSession: async ({ sessionId }) => ({
				live: true,
				cursor: {
					epoch: sessionId === "old" ? "e" : "new",
					seq: outcome === "changed" && reads++ > 0 ? seq + 1 : seq,
				},
				session: {
					status:
						sessionId === "old"
							? original
							: !started
								? "starting"
								: outcome === "dead"
									? "dead"
									: "idle",
					harness: "codex-acp",
					harnessSessionId:
						started && outcome === "other" ? "different" : harnessSessionId,
					agentConfigId: "profile",
					queuedCount: 0,
					scopeId: "workspace",
					sessionId,
					launchTerminalId: null,
					epoch: sessionId === "old" ? "e" : "new",
					title: null,
					updatedAt: 1,
					closedAt: null,
					closedByUser: false,
				},
			}),
			recoverTurn: async () => {
				throw Error("No procedure found on path recoverTurn");
			},
			prompt: async (input) => {
				calls.push(input);
				return { itemId: "sent", queued: false, steered: false };
			},
			createSession: async (input) => {
				calls.push(input);
				if (outcome === "reject") throw Error("creation failed");
				return { sessionId: "next", epoch: "new" };
			},
		},
	});
	return { calls, result };
}

test("a sign-in failure before the native session opened starts the same configuration fresh", async () => {
	const { calls, result } = restart(null);
	expect(await result).toBe("next");
	expect(calls).toEqual([
		{
			commandId: "command",
			workspaceId: "workspace",
			harness: "codex-acp",
			agentConfigId: "profile",
		},
		{ commandId: "command", sessionId: "next", clientId: "command", content },
	]);
});

test("an existing conversation resumes after login", async () => {
	const { calls, result } = restart("native");
	await result;
	expect(calls[0]).toMatchObject({
		resume: { harnessSessionId: "native", replacesSessionId: "old" },
	});
});

test("a chat that changed since the failure stays open", async () => {
	const { calls, result } = restart("native", 4);
	expect(await result).toBeNull();
	expect(calls).toEqual([]);
});

test("a dead agent still offers restart for crashes and lost sessions", async () => {
	for (const kind of ["crashed", "session_lost", "network"] as const) {
		const state: SessionSnapshot = {
			...snapshot,
			session: { status: "dead", harness: "codex-acp" },
			turns: new Map([
				[failed.id, { ...failed, error: { kind, message: "failed" } }],
			]),
		};
		expect(latestFailure(state)?.kind).toBe(
			kind === "network" ? undefined : kind,
		);
	}
	expect(await restart("native", 3, "idle", "dead").result).toBe("next");
});

test("a limit dismissal covers the same turn after the host clears the limit", () => {
	const limited: SessionSnapshot = {
		...snapshot,
		session: {
			harness: "codex-acp",
			status: "idle",
			usageLimit: { hitAtMs: 1 },
		},
		turns: new Map([
			[
				failed.id,
				{ ...failed, error: { kind: "usage_limit", message: "limit" } },
			],
		]),
	};
	const cleared = { ...limited, session: snapshot.session };
	expect(latestFailure(cleared, latestTurn(limited)?.id)).toBeUndefined();
	expect(latestFailure(cleared, "older")?.kind).toBe("usage_limit");
});

test("startup failure, disconnection or a different conversation never gets a retry", async () => {
	for (const outcome of ["dead", "disconnect", "other"] as const) {
		expect(await restart("native", 3, outcome).result).toBeNull();
	}
});
test("a failed first-prompt restart leaves the original accessible", async () => {
	const { calls, result } = restart(null, 3, "reject");
	await expect(result).rejects.toThrow("creation failed");
	expect(calls).not.toContainEqual(
		expect.objectContaining({ clientId: "command" }),
	);
	for (const outcome of ["dead", "disconnect", "changed"] as const) {
		const first = restart(null, 3, outcome);
		expect(await first.result).toBeNull();
		expect(first.calls).toHaveLength(1);
	}
});

test("a replacement closed during startup cannot leave the retry locked", async () => {
	const { calls, result } = restart(null, 3, "silent");
	expect(await result).toBeNull();
	expect(calls).toContain("unsubscribed");
	expect(calls).not.toContainEqual(
		expect.objectContaining({ clientId: "command" }),
	);
});
