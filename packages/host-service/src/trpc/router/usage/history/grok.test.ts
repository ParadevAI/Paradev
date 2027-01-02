import { afterAll, describe, expect, spyOn, test } from "bun:test";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectGrokEntries } from "./grok";
import { groupEntriesByDay } from "./leaderboard-days";
import type { UsageLogEntry } from "./parse";

const home = mkdtempSync(join(tmpdir(), "grok-usage-"));
afterAll(() => rmSync(home, { recursive: true, force: true }));

function writeFixture({
	sid,
	promptTokens,
	cachedTokens,
	ts,
}: {
	sid: string;
	promptTokens: number;
	cachedTokens: number;
	ts: string;
}) {
	mkdirSync(join(home, "logs"), { recursive: true });
	const line = JSON.stringify({
		ts,
		sid,
		msg: "shell.turn.inference_done",
		ctx: {
			prompt_tokens: promptTokens,
			cached_prompt_tokens: cachedTokens,
			completion_tokens: 40,
			reasoning_tokens: 15,
		},
	});
	const noise = JSON.stringify({ ts, sid, msg: "shell.turn.started", ctx: {} });
	writeFileSync(join(home, "logs", "unified.jsonl"), `${noise}\n${line}\n`);

	const sessionDir = join(home, "sessions", "%2Ftmp%2Fproj", sid);
	mkdirSync(sessionDir, { recursive: true });
	writeFileSync(
		join(sessionDir, "summary.json"),
		JSON.stringify({
			info: { id: sid, cwd: "/tmp/proj" },
			current_model_id: "grok-4.6",
			session_summary: "Fix the flaky test",
		}),
	);
}

describe("collectGrokEntries", () => {
	test.each([
		["multiple calls", 3, 2],
		["missing call counts", undefined, undefined],
	] as const)("uses an approximate base rate for a large turn with %s", async (name, turnCalls, modelCalls) => {
		const root = join(home, name);
		const dir = join(root, "agent-host", "sessions", "long");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "usage.json"),
			JSON.stringify({
				turns: [
					{
						modelCalls: turnCalls,
						modelUsage: {
							"grok-4.7": { inputTokens: 210_000, modelCalls },
							"grok-5-beta": { inputTokens: 260_000, modelCalls: 1 },
						},
					},
				],
			}),
		);
		const out: UsageLogEntry[] = [];
		await collectGrokEntries(root, 0, out);
		expect(groupEntriesByDay(out)).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					model: "grok-4.7",
					usdEstimate: 0.42,
					approximate: true,
				}),
				expect.objectContaining({
					model: "grok-5-beta",
					usdEstimate: 0.52,
					approximate: false,
				}),
			]),
		);
	});

	test("uses turn totals to split cached input when models omit their totals", async () => {
		const root = join(home, "turn-cache");
		const dir = join(root, "agent-host", "sessions", "cached");
		mkdirSync(dir, { recursive: true });
		const usage = { inputTokens: 100, cachedReadTokens: 60, outputTokens: 40 };
		writeFileSync(
			join(dir, "usage.json"),
			JSON.stringify({
				turns: [
					{ ...usage, totalTokens: 140, modelUsage: { "grok-5-beta": usage } },
					{
						...usage,
						cacheCreationTokens: 5,
						totalTokens: 140,
						modelUsage: {
							"grok-5-beta": {
								inputTokens: 70,
								cachedReadTokens: 50,
								outputTokens: 25,
							},
							"grok-4.6": {
								inputTokens: 30,
								cachedReadTokens: 10,
								cacheCreationTokens: 5,
								outputTokens: 15,
							},
						},
					},
					{ ...usage, totalTokens: 200, modelUsage: { "grok-5-beta": usage } },
				],
			}),
		);
		const out: UsageLogEntry[] = [];
		await collectGrokEntries(root, 0, out);
		expect(
			out.map(({ model, uncachedInput, cachedInput, cacheWrite5m, output }) => [
				model,
				uncachedInput,
				cachedInput,
				cacheWrite5m,
				output,
			]),
		).toEqual([
			["grok-5-beta", 40, 60, 0, 40],
			["grok-5-beta", 20, 50, 0, 25],
			["grok-4.6", 15, 10, 5, 15],
			["grok-5-beta", 100, 60, 0, 40],
		]);
	});

	test("keeps the turn's cache when the model breakdown is incomplete", async () => {
		const root = join(home, "missing-cache");
		const dir = join(root, "agent-host", "sessions", "partial");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "usage.json"),
			JSON.stringify({
				turns: [
					{
						inputTokens: 100,
						cachedReadTokens: 60,
						outputTokens: 40,
						totalTokens: 140,
						modelUsage: {
							"grok-5-beta": { inputTokens: 100, outputTokens: 40 },
						},
					},
				],
			}),
		);
		const out: UsageLogEntry[] = [];
		await collectGrokEntries(root, 0, out);
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({
			model: "grok-5-beta",
			uncachedInput: 40,
			cachedInput: 60,
			output: 40,
		});
	});

	test("only recent usage files count toward the session limit across hosts", async () => {
		const root = join(home, "expired");
		const expired = join(root, "agent-host", "sessions", "old");
		mkdirSync(expired, { recursive: true });
		const oldFile = join(expired, "usage.json");
		writeFileSync(oldFile, JSON.stringify({ turns: [{ inputTokens: 1 }] }));
		utimesSync(oldFile, 10, 10);
		for (const sid of ["one", "two"]) {
			const dir = join(root, "agent-host-daemon", "sessions", sid);
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, "usage.json"),
				JSON.stringify({ turns: [{ inputTokens: 7 }] }),
			);
		}
		const out: UsageLogEntry[] = [];
		expect(await collectGrokEntries(root, 30_000, out, undefined, 1)).toBe(1);
		expect(out.map((entry) => entry.uncachedInput)).toEqual([7]);
	});

	test("attributes each turn to the models that ran it, even after switching", async () => {
		const root = join(home, "models");
		const dir = join(root, "agent-host", "sessions", "mixed");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "grok-session-model"), "grok-5-beta");
		writeFileSync(
			join(dir, "usage.json"),
			JSON.stringify({
				turns: [
					{ turnNumber: 1, primaryModelId: "grok-4.6", inputTokens: 8 },
					{
						turnNumber: 2,
						inputTokens: 30,
						primaryModelId: "grok-5-beta",
						modelUsage: {
							"grok-5-beta": { inputTokens: 20 },
							"grok-4.6": { inputTokens: 10 },
						},
					},
				],
			}),
		);
		const out: UsageLogEntry[] = [];
		await collectGrokEntries(root, 0, out);
		expect(
			out.map(({ model, uncachedInput }) => [model, uncachedInput]),
		).toEqual([
			["grok-4.6", 8],
			["grok-5-beta", 20],
			["grok-4.6", 10],
		]);
	});

	test("merges overlapping daemon sessions without counting shared turns twice", async () => {
		const root = join(home, "daemon");
		const first = { turnId: "first", inputTokens: 7 };
		for (const host of ["agent-host", "agent-host-daemon"]) {
			const dir = join(root, host, "sessions", "shared");
			mkdirSync(dir, { recursive: true });
			const turns =
				host === "agent-host"
					? [first]
					: [first, { turnId: "second", inputTokens: 8 }];
			writeFileSync(join(dir, "usage.json"), JSON.stringify({ turns }));
		}
		const out: UsageLogEntry[] = [];
		expect(await collectGrokEntries(root, 0, out)).toBe(1);
		expect(out.map((entry) => entry.uncachedInput)).toEqual([7, 8]);
	});

	test("reports unreadable usage by path and ignores missing optional files", async () => {
		const root = join(home, "errors");
		const dir = join(root, "agent-host", "sessions", "bad");
		mkdirSync(dir, { recursive: true });
		const path = join(dir, "usage.json");
		writeFileSync(path, "{invalid");
		const good = join(root, "agent-host-daemon", "sessions", "good");
		mkdirSync(good, { recursive: true });
		writeFileSync(
			join(good, "usage.json"),
			JSON.stringify({ turns: [{ inputTokens: 1 }] }),
		);
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const out: UsageLogEntry[] = [];
			await collectGrokEntries(root, 0, out);
			expect(out[0]?.sessionId).toBe("good");
			expect(warn).toHaveBeenCalledTimes(1);
			expect(warn).toHaveBeenCalledWith(
				expect.any(String),
				path,
				"SyntaxError",
			);
		} finally {
			warn.mockRestore();
		}
	});

	test("reads Grok Build 2 turns without counting the session totals", async () => {
		const root = join(home, "grok-2");
		const session = join(root, "agent-host", "sessions", "sid-3");
		mkdirSync(session, { recursive: true });
		writeFileSync(join(session, "grok-session-model"), "grok-5-beta");
		writeFileSync(
			join(session, "meta.json"),
			JSON.stringify({ workspacePaths: ["/tmp/project"], title: "Fix tests" }),
		);
		const endedAt = "2026-12-22T12:00:00.482887147+00:00";
		writeFileSync(
			join(session, "usage.json"),
			JSON.stringify({
				sessionId: "sid-3",
				session: { totalTokens: 240 },
				turns: [
					{ endedAt: "2026-12-20T12:00:00Z", inputTokens: 100 },
					{ endedAt, inputTokens: 0, outputTokens: 0 },
					{
						endedAt,
						inputTokens: 100,
						cachedReadTokens: 60,
						outputTokens: 40,
						reasoningTokens: 10,
						totalTokens: 140,
					},
				],
			}),
		);
		const out: UsageLogEntry[] = [];
		const labels = new Map<string, string>();
		const cutoff = Date.parse("2026-12-21T00:00:00Z");
		expect(await collectGrokEntries(root, cutoff, out, labels)).toBe(1);
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({
			agent: "grok",
			model: "grok-5-beta",
			cwd: "/tmp/project",
			sessionId: "sid-3",
			timestampMs: Date.parse(endedAt),
			uncachedInput: 40,
			cachedInput: 60,
			output: 40,
			reasoningOutput: 10,
		});
		expect(labels.get("sid-3")).toBe("Fix tests");
	});

	test("joins unified-log turns with session metadata", async () => {
		writeFixture({
			sid: "sid-1",
			promptTokens: 1000,
			cachedTokens: 600,
			ts: "2026-08-20T12:00:00.000Z",
		});
		const out: UsageLogEntry[] = [];
		const labels = new Map<string, string>();
		const scanned = await collectGrokEntries(home, 0, out, labels);
		expect(scanned).toBe(1);
		expect(out).toHaveLength(1);
		expect(out[0]).toMatchObject({
			agent: "grok",
			model: "grok-4.6",
			cwd: "/tmp/proj",
			sessionId: "sid-1",
			// prompt_tokens includes cached tokens (OpenAI-compatible API).
			uncachedInput: 400,
			cachedInput: 600,
			output: 40,
			reasoningOutput: 15,
		});
		expect(labels.get("sid-1")).toBe("Fix the flaky test");
	});

	test("drops turns before the cutoff", async () => {
		writeFixture({
			sid: "sid-2",
			promptTokens: 100,
			cachedTokens: 0,
			ts: "2026-08-20T12:00:00.000Z",
		});
		const out: UsageLogEntry[] = [];
		await collectGrokEntries(home, Date.parse("2026-08-21T00:00:00.000Z"), out);
		expect(out).toHaveLength(0);
	});

	test("missing home contributes nothing", async () => {
		const out: UsageLogEntry[] = [];
		const scanned = await collectGrokEntries(join(home, "absent"), 0, out);
		expect(scanned).toBe(0);
		expect(out).toHaveLength(0);
	});
});
