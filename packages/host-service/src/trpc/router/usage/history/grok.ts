/**
 * Grok Build 2 stores turns under agent-host or agent-host-daemon in sessions/<sid>/usage.json.
 * Older releases log shell.turn.inference_done in logs/unified.jsonl.
 */

import { createReadStream } from "node:fs";
import { opendir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { text } from "node:stream/consumers";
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

const MAX_SESSION_FILES = 4096;
const MAX_METADATA_BYTES = 32 * 1024 * 1024;
const MAX_USAGE_FILE_BYTES = 64 * 1024 * 1024;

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
	let visited = 0;
	for await (const group of subdirectories(sessionsDir)) {
		const groupDir = join(sessionsDir, group);
		for await (const sid of subdirectories(groupDir)) {
			if (!wantedSids.has(sid) || meta.has(sid)) continue;
			if (++visited > MAX_SESSION_FILES) return meta;
			const file = await readSessionFile<{
				info?: { cwd?: string };
				current_model_id?: string;
				session_summary?: string;
				generated_title?: string;
			}>(join(groupDir, sid, "summary.json"), JSON.parse);
			const summary = file?.value;
			if (!summary) continue;
			meta.set(sid, {
				model:
					typeof summary.current_model_id === "string"
						? summary.current_model_id
						: null,
				cwd: typeof summary.info?.cwd === "string" ? summary.info.cwd : null,
				label: summary.session_summary || summary.generated_title || null,
			});
			if (meta.size === wantedSids.size) return meta;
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
	} catch (error) {
		reportReadFailure(logPath, error);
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

interface GrokUsage {
	modelCalls?: number;
	inputTokens?: number;
	outputTokens?: number;
	cachedReadTokens?: number;
	cacheCreationTokens?: number;
	reasoningTokens?: number;
	totalTokens?: number;
}

interface GrokTurn extends GrokUsage {
	turnId?: string;
	turnNumber?: number;
	endedAt?: string;
	primaryModelId?: string;
	modelUsage?: Record<string, GrokUsage>;
}

interface GrokUsageFile {
	sessionId?: string;
	turns?: GrokTurn[];
}

function reportReadFailure(path: string, error: unknown) {
	const code = (error as NodeJS.ErrnoException)?.code;
	if (code !== "ENOENT") {
		console.warn(
			"[usage] Could not read Grok history",
			path,
			code ?? (error instanceof Error ? error.name : "unknown error"),
		);
	}
}

async function* subdirectories(root: string) {
	try {
		for await (const entry of await opendir(root)) {
			if (entry.isDirectory()) yield entry.name;
		}
	} catch (error) {
		reportReadFailure(root, error);
	}
}

async function* sessionDirectories(home: string) {
	for (const host of ["agent-host", "agent-host-daemon"]) {
		const root = join(home, host, "sessions");
		for await (const name of subdirectories(root)) {
			yield { dir: join(root, name), name };
		}
	}
}

async function readSessionFile<T>(
	path: string,
	parse: (raw: string) => T,
	{ cutoffMs = 0, maxBytes = MAX_METADATA_BYTES } = {},
) {
	try {
		const file = await stat(path);
		if (!file.isFile() || file.mtimeMs < cutoffMs || !file.size) return;
		if (file.size > maxBytes) {
			console.warn("[usage] Skipping oversized Grok file", path);
			return;
		}
		const raw = await text(createReadStream(path, { end: file.size - 1 }));
		return { value: parse(raw), mtimeMs: file.mtimeMs };
	} catch (error) {
		reportReadFailure(path, error);
	}
}

function turnModels(
	turn: GrokTurn,
	sessionModel: string,
): [string, GrokUsage][] {
	const primary =
		typeof turn.primaryModelId === "string" ? turn.primaryModelId.trim() : "";
	const models = Object.entries(turn.modelUsage ?? {}).filter(
		([id, usage]) => id.trim() && usage && typeof usage === "object",
	);
	if (!models.length) return [[primary || sessionModel, turn]];

	const aggregate: GrokUsage = { ...turn };
	let incomplete = false;
	for (const field of [
		"inputTokens",
		"outputTokens",
		"cachedReadTokens",
		"cacheCreationTokens",
		"reasoningTokens",
	] as const) {
		const sum = models.reduce((n, [, usage]) => n + num(usage[field]), 0);
		if (!num(turn[field])) aggregate[field] = sum;
		else if (num(turn[field]) !== sum) incomplete = true;
	}
	if (!incomplete) return models;
	const onlyModel = models.length === 1 ? models[0]?.[0] : undefined;
	return [[primary || onlyModel || sessionModel, aggregate]];
}

export async function collectGrokEntries(
	home: string,
	cutoffMs: number,
	out: UsageLogEntry[],
	sessionLabels?: Map<string, string>,
	maxSessionFiles = MAX_SESSION_FILES,
): Promise<number> {
	const legacy = await collectLegacyEntries(home, cutoffMs, out, sessionLabels);
	const sessions = new Map<string, Set<string | number>>();
	let remaining = maxSessionFiles;
	for await (const { dir, name } of sessionDirectories(home)) {
		if (remaining <= 0) break;
		const file = await readSessionFile<GrokUsageFile>(
			join(dir, "usage.json"),
			JSON.parse,
			{ cutoffMs, maxBytes: MAX_USAGE_FILE_BYTES },
		);
		if (!file || !Array.isArray(file.value?.turns)) continue;
		remaining--;
		const { sessionId: id, turns } = file.value;
		const sessionId = typeof id === "string" && id ? id : name;
		const seen = sessions.get(sessionId) ?? new Set<string | number>();
		sessions.set(sessionId, seen);
		const [meta, model] = await Promise.all([
			readSessionFile<{ workspacePaths?: string[]; title?: string }>(
				join(dir, "meta.json"),
				JSON.parse,
			),
			readSessionFile(join(dir, "grok-session-model"), (raw) => raw.trim()),
		]);
		const cwd = meta?.value?.workspacePaths?.[0];
		const label = toSessionLabel(meta?.value?.title);
		for (const [index, turn] of turns.entries()) {
			if (!turn) continue;
			const timestampMs = entryTimestamp(turn.endedAt, file.mtimeMs);
			if (timestampMs < cutoffMs) continue;
			const key = turn.turnId || (turn.turnNumber ?? index + 1);
			if (seen.has(key)) continue;
			const models = turnModels(turn, model?.value || "unknown");
			const turnTotal = num(turn.totalTokens);
			const turnIncludesCache =
				turnTotal > 0 &&
				turnTotal ===
					models.reduce(
						(sum, [, usage]) =>
							sum + num(usage.inputTokens) + num(usage.outputTokens),
						0,
					);
			for (const [modelId, usage] of models) {
				const input = num(usage.inputTokens);
				const output = num(usage.outputTokens);
				const cached = num(usage.cachedReadTokens);
				const created = num(usage.cacheCreationTokens);
				if (input + output + cached + created === 0) continue;
				const inputIncludesCache = num(usage.totalTokens)
					? num(usage.totalTokens) === input + output
					: turnIncludesCache;
				out.push({
					agent: "grok",
					sessionId,
					model: modelId,
					modelCalls: num(usage.modelCalls) || num(turn.modelCalls),
					cwd: typeof cwd === "string" ? cwd : null,
					timestampMs,
					uncachedInput: inputIncludesCache
						? Math.max(0, input - cached - created)
						: input,
					cachedInput: cached,
					cacheWrite5m: created,
					cacheWrite1h: 0,
					output,
					reasoningOutput: num(usage.reasoningTokens),
				});
				seen.add(key);
				if (label) sessionLabels?.set(sessionId, label);
			}
		}
	}
	return legacy + sessions.size;
}
