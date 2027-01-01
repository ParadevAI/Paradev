/**
 * Grok Build 2 stores turns in agent-host/sessions/<sid>/usage.json.
 * Older releases log shell.turn.inference_done in logs/unified.jsonl.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { UsageLogEntry } from "./parse";
import { entryTimestamp, forEachLine, num, toSessionLabel } from "./parse";

export function grokHomes(): string[] {
	const homes = new Set<string>([join(homedir(), ".grok")]);
	const fromEnv = process.env.GROK_HOME?.trim();
	if (fromEnv) homes.add(fromEnv);
	return [...homes];
}

interface GrokUnifiedLine {
	ts?: string;
	sid?: string;
	msg?: string;
	ctx?: {
		prompt_tokens?: number;
		cached_prompt_tokens?: number;
		completion_tokens?: number;
		reasoning_tokens?: number;
	};
}

interface GrokSessionMeta {
	model: string | null;
	cwd: string | null;
	label: string | null;
}

// One corrupt or enormous sessions root must not stall the scan.
const MAX_SESSION_DIRS = 4096;

/**
 * Indexes `<home>/sessions/<encoded-cwd>/<sid>` by sid. Only summary.json is
 * read, and only for sids the caller actually saw in the unified log.
 */
async function indexGrokSessions(
	home: string,
	wantedSids: ReadonlySet<string>,
): Promise<Map<string, GrokSessionMeta>> {
	const meta = new Map<string, GrokSessionMeta>();
	const sessionsDir = join(home, "sessions");
	let groups: string[];
	try {
		const entries = await readdir(sessionsDir, { withFileTypes: true });
		groups = entries
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch {
		return meta;
	}
	let visited = 0;
	for (const group of groups) {
		let sids: string[];
		try {
			const entries = await readdir(join(sessionsDir, group), {
				withFileTypes: true,
			});
			sids = entries
				.filter((entry) => entry.isDirectory())
				.map((entry) => entry.name);
		} catch {
			continue;
		}
		for (const sid of sids) {
			if (++visited > MAX_SESSION_DIRS) return meta;
			if (!wantedSids.has(sid) || meta.has(sid)) continue;
			try {
				const raw = await readFile(
					join(sessionsDir, group, sid, "summary.json"),
					"utf-8",
				);
				const summary = JSON.parse(raw) as {
					info?: { cwd?: string };
					current_model_id?: string;
					session_summary?: string;
					generated_title?: string;
				};
				meta.set(sid, {
					model:
						typeof summary.current_model_id === "string"
							? summary.current_model_id
							: null,
					cwd: typeof summary.info?.cwd === "string" ? summary.info.cwd : null,
					label: summary.session_summary || summary.generated_title || null,
				});
			} catch {
				// Missing/corrupt summary — the entries still count, unattributed.
			}
		}
	}
	return meta;
}

async function collectLegacyEntries(
	home: string,
	cutoffMs: number,
	out: UsageLogEntry[],
	sessionLabels?: Map<string, string>,
): Promise<number> {
	const logPath = join(home, "logs", "unified.jsonl");
	let mtimeMs: number;
	try {
		mtimeMs = (await stat(logPath)).mtimeMs;
	} catch {
		return 0;
	}

	interface PendingEntry {
		sid: string;
		entry: UsageLogEntry;
	}
	const pending: PendingEntry[] = [];
	await forEachLine(logPath, (line) => {
		if (!line.includes('"shell.turn.inference_done"')) return;
		let parsed: GrokUnifiedLine;
		try {
			parsed = JSON.parse(line);
		} catch {
			return;
		}
		if (parsed.msg !== "shell.turn.inference_done") return;
		const ctx = parsed.ctx;
		const sid = typeof parsed.sid === "string" ? parsed.sid : "";
		if (!ctx || !sid) return;
		const timestampMs = entryTimestamp(parsed.ts, mtimeMs);
		if (timestampMs < cutoffMs) return;

		// xAI's API is OpenAI-compatible: prompt_tokens INCLUDES cached tokens.
		const prompt = num(ctx.prompt_tokens);
		const cached = num(ctx.cached_prompt_tokens);
		pending.push({
			sid,
			entry: {
				agent: "grok",
				model: "unknown",
				timestampMs,
				cwd: null,
				sessionId: sid,
				uncachedInput: Math.max(0, prompt - cached),
				cachedInput: cached,
				cacheWrite5m: 0,
				cacheWrite1h: 0,
				output: num(ctx.completion_tokens),
				// Reasoning is a subset of completion tokens — never added on top.
				reasoningOutput: num(ctx.reasoning_tokens),
			},
		});
	});
	if (pending.length === 0) return 1;

	const wanted = new Set(pending.map(({ sid }) => sid));
	const sessions = await indexGrokSessions(home, wanted);
	for (const { sid, entry } of pending) {
		const meta = sessions.get(sid);
		if (meta) {
			if (meta.model) entry.model = meta.model;
			entry.cwd = meta.cwd;
			if (meta.label) sessionLabels?.set(sid, meta.label);
		}
		out.push(entry);
	}
	return 1;
}

interface GrokTurn {
	endedAt?: string;
	inputTokens?: number;
	outputTokens?: number;
	cachedReadTokens?: number;
	cacheCreationTokens?: number;
	reasoningTokens?: number;
	totalTokens?: number;
}

async function readJson<T>(path: string): Promise<T | undefined> {
	try {
		return JSON.parse(await readFile(path, "utf8"));
	} catch {
		return undefined;
	}
}

export async function collectGrokEntries(
	home: string,
	cutoffMs: number,
	out: UsageLogEntry[],
	sessionLabels?: Map<string, string>,
): Promise<number> {
	let scanned = await collectLegacyEntries(home, cutoffMs, out, sessionLabels);
	const root = join(home, "agent-host", "sessions");
	const sessions = await readdir(root, { withFileTypes: true }).catch(() => []);
	for (const session of sessions.slice(0, MAX_SESSION_DIRS)) {
		if (!session.isDirectory()) continue;
		const dir = join(root, session.name);
		const path = join(dir, "usage.json");
		const file = await stat(path).catch(() => null);
		if (!file?.isFile() || file.mtimeMs < cutoffMs) continue;
		scanned++;
		const usage = await readJson<{ turns?: GrokTurn[] }>(path);
		if (!Array.isArray(usage?.turns)) continue;
		const [meta, model] = await Promise.all([
			readJson<{ workspacePaths?: string[]; title?: string }>(
				join(dir, "meta.json"),
			),
			readFile(join(dir, "grok-session-model"), "utf8").catch(() => ""),
		]);
		const cwd = meta?.workspacePaths?.[0];
		const label = toSessionLabel(meta?.title);
		for (const turn of usage.turns) {
			if (!turn) continue;
			const timestampMs = entryTimestamp(turn.endedAt, file.mtimeMs);
			if (timestampMs < cutoffMs) continue;
			const input = num(turn.inputTokens);
			const output = num(turn.outputTokens);
			const cached = num(turn.cachedReadTokens);
			const created = num(turn.cacheCreationTokens);
			if (input + output + cached + created === 0) continue;
			const inputIncludesCache = num(turn.totalTokens) === input + output;
			out.push({
				agent: "grok",
				sessionId: session.name,
				model: model.trim() || "unknown",
				cwd: typeof cwd === "string" ? cwd : null,
				timestampMs,
				uncachedInput: inputIncludesCache
					? Math.max(0, input - cached - created)
					: input,
				cachedInput: cached,
				cacheWrite5m: created,
				cacheWrite1h: 0,
				output,
				reasoningOutput: num(turn.reasoningTokens),
			});
			if (label) sessionLabels?.set(session.name, label);
		}
	}
	return scanned;
}
