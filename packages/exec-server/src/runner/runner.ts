import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import {
	closeSync,
	existsSync,
	mkdirSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	statSync,
	writeFileSync,
	writeSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { ExecError } from "../errors";
import { compileLinePattern, type LinePattern } from "../pattern";
import {
	MAX_CHUNK_BYTES,
	MAX_MATCHED_LINES,
	type ProcessExited,
	type ProcessMatched,
} from "../protocol";
import {
	type AgentJobMeta,
	type AgentJobStatus,
	formatJobFooter,
	formatJobHeader,
	JOB_LOG_FIELD_WIDTHS,
} from "./utils/jobLog";

const RUNNING_FOR_INTERVAL_MS = 5_000;
const KILL_GRACE_MS = 3_000;
const DEFAULT_MAX_RUNTIME_MS = 6 * 60 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_LOG_BYTES = 50 * 1024 * 1024;
const DEFAULT_MATCH_INTERVAL_MS = 5_000;
const MAX_MATCHED_LINE_CHARS = 1_000;

type Timer = ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>;

export interface JobNotifier {
	exited(event: ProcessExited): void;
	matched(event: ProcessMatched): void;
}

export interface StartJobInput {
	jobId?: string;
	callId: string;
	sessionId: string;
	workspaceId?: string;
	cwd: string;
	command: string;
	description?: string;
	maxRuntimeMs?: number;
	env?: Record<string, string>;
	notify?: { exit?: boolean; linePattern?: string };
}

export interface JobOutput {
	jobId: string;
	status: AgentJobStatus;
	chunk: string;
	nextOffset: number;
	exitCode: number | null;
	matched: boolean;
	logPath: string;
}

interface LiveJob {
	meta: AgentJobMeta;
	child: ChildProcess;
	fd: number;
	headerBytes: number;
	bodyBytes: number;
	statusAt: number;
	runningForAt: number;
	timers: Timer[];
	changed: EventEmitter;
	notifyExit: boolean;
	linePattern: LinePattern | null;
	lineDecoder: StringDecoder;
	partialLine: string;
	logFull: boolean;
	pendingLines: string[];
	lastMatchAt: number;
	matchTimer: Timer | null;
}

export interface AgentJobRunnerOptions {
	rootDir: string;
	onFinish?: (meta: AgentJobMeta) => void;
	notifier?: JobNotifier;
	now?: () => number;
	baseEnv?: NodeJS.ProcessEnv;
	maxLogBytes?: number;
	matchIntervalMs?: number;
}

export class AgentJobNotFoundError extends ExecError {
	constructor(jobId: string) {
		super("NOT_FOUND", `Agent job not found: ${jobId}`);
		this.name = "AgentJobNotFoundError";
	}
}

export function jobIdForCall(callId: string): string {
	return `j_${createHash("sha256").update(callId).digest("hex").slice(0, 20)}`;
}

export class AgentJobRunner {
	private readonly live = new Map<string, LiveJob>();
	private readonly now: () => number;

	constructor(private readonly options: AgentJobRunnerOptions) {
		this.now = options.now ?? Date.now;
		mkdirSync(options.rootDir, { recursive: true });
		this.markInterruptedJobsLost();
		void this.sweep();
	}

	start(input: StartJobInput): AgentJobMeta {
		const jobId = input.jobId ?? jobIdForCall(input.callId);
		const key = liveKey(input.sessionId, jobId);
		const existing =
			this.live.get(key)?.meta ?? this.readMeta(input.sessionId, jobId);
		if (existing) return existing;

		const dir = join(this.options.rootDir, safeSegment(input.sessionId));
		mkdirSync(dir, { recursive: true });
		const logPath = join(dir, `${jobId}.log`);
		const meta: AgentJobMeta = {
			jobId,
			callId: input.callId,
			sessionId: input.sessionId,
			workspaceId: input.workspaceId ?? null,
			cwd: input.cwd,
			command: input.command,
			description: input.description ?? null,
			pid: null,
			status: "running",
			exitCode: null,
			startedAt: new Date(this.now()).toISOString(),
			endedAt: null,
			bodyBytes: 0,
			logPath,
		};

		const child = spawn("bash", ["-c", input.command], {
			cwd: input.cwd,
			env: { ...(this.options.baseEnv ?? process.env), ...input.env },
			detached: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
		meta.pid = child.pid ?? null;

		const header = formatJobHeader(meta, 0);
		const fd = openSync(logPath, "w+");
		writeSync(fd, header.text, 0);
		this.writeMeta(meta);

		const job: LiveJob = {
			meta,
			child,
			fd,
			headerBytes: Buffer.byteLength(header.text),
			bodyBytes: 0,
			statusAt: header.statusAt,
			runningForAt: header.runningForAt,
			timers: [],
			changed: new EventEmitter(),
			notifyExit: input.notify?.exit ?? false,
			linePattern:
				input.notify?.linePattern === undefined
					? null
					: compileLinePattern(input.notify.linePattern),
			lineDecoder: new StringDecoder("utf8"),
			partialLine: "",
			logFull: false,
			pendingLines: [],
			lastMatchAt: Number.NEGATIVE_INFINITY,
			matchTimer: null,
		};
		job.changed.setMaxListeners(0);
		this.live.set(key, job);

		const maxLogBytes = this.options.maxLogBytes ?? DEFAULT_MAX_LOG_BYTES;
		const write = (data: Buffer) => {
			writeSync(job.fd, data, 0, data.length, job.headerBytes + job.bodyBytes);
			job.bodyBytes += data.length;
		};
		const append = (data: Buffer) => {
			this.matchLines(job, job.lineDecoder.write(data));
			if (job.logFull) return;
			const room = maxLogBytes - job.bodyBytes;
			if (data.length <= room) {
				write(data);
			} else {
				job.logFull = true;
				write(data.subarray(0, room));
				write(
					Buffer.from(
						`\n[The output passed ${maxLogBytes} bytes. The rest is not kept.]\n`,
					),
				);
			}
			job.changed.emit("change");
		};
		child.stdout?.on("data", append);
		child.stderr?.on("data", append);
		child.on("error", (error) => {
			append(Buffer.from(`${error.message}\n`));
			this.finish(job, "failed", null);
		});
		child.on("close", (code, signal) => {
			if (job.meta.status !== "running") return;
			if (signal) this.finish(job, "killed", null);
			else this.finish(job, code === 0 ? "done" : "failed", code);
		});

		job.timers.push(
			setInterval(() => this.writeRunningFor(job), RUNNING_FOR_INTERVAL_MS),
			setTimeout(
				() => this.kill(input.sessionId, jobId, "timed_out"),
				input.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS,
			),
		);
		for (const timer of job.timers) unref(timer);
		return meta;
	}

	hasRunning(): boolean {
		return this.live.size > 0;
	}

	get(sessionId: string, jobId: string): AgentJobMeta {
		const meta =
			this.live.get(liveKey(sessionId, jobId))?.meta ??
			this.readMeta(sessionId, jobId);
		if (!meta) throw new AgentJobNotFoundError(jobId);
		return meta;
	}

	async output(input: {
		sessionId: string;
		jobId: string;
		fromOffset: number;
		waitMs: number;
		pattern?: string;
	}): Promise<JobOutput> {
		const regex = input.pattern ? compileLinePattern(input.pattern) : null;
		const key = liveKey(input.sessionId, input.jobId);
		const live = this.live.get(key);
		const scan = regex ? this.lineScan(regex) : null;
		const ready = () => {
			const meta = this.get(input.sessionId, input.jobId);
			if (meta.status !== "running") return true;
			const bodyBytes = live?.bodyBytes ?? meta.bodyBytes;
			if (scan) return scan(meta, bodyBytes);
			return bodyBytes > input.fromOffset;
		};

		if (live && !ready() && input.waitMs > 0) {
			await new Promise<void>((resolve) => {
				const done = () => {
					if (!ready()) return;
					cleanup();
				};
				const cleanup = () => {
					clearTimeout(timer);
					live.changed.off("change", done);
					resolve();
				};
				const timer = setTimeout(cleanup, input.waitMs);
				live.changed.on("change", done);
			});
		}

		const meta = this.get(input.sessionId, input.jobId);
		const bodyBytes = this.live.get(key)?.bodyBytes ?? meta.bodyBytes;
		const end = Math.min(bodyBytes, input.fromOffset + MAX_CHUNK_BYTES);
		const chunk = this.readBody(meta, input.fromOffset, end);
		return {
			jobId: meta.jobId,
			status: meta.status,
			chunk,
			nextOffset: Math.max(input.fromOffset, end),
			exitCode: meta.exitCode,
			matched: scan ? scan(meta, bodyBytes) : false,
			logPath: meta.logPath,
		};
	}

	kill(
		sessionId: string,
		jobId: string,
		status: AgentJobStatus = "killed",
	): void {
		const job = this.live.get(liveKey(sessionId, jobId));
		if (!job || job.meta.status !== "running") return;
		const pid = job.child.pid;
		this.finish(job, status, null);
		if (pid === undefined) return;
		signalGroup(pid, "SIGTERM");
		unref(setTimeout(() => signalGroup(pid, "SIGKILL"), KILL_GRACE_MS));
	}

	// Every host-service process sweeps the same tree, so a sweep can lose an
	// rm race to another one (EPERM on macOS).
	async sweep(): Promise<void> {
		const cutoff = this.now() - RETENTION_MS;
		for (const session of safeReaddir(this.options.rootDir)) {
			const dir = join(this.options.rootDir, session);
			try {
				for (const file of safeReaddir(dir)) {
					if (!file.endsWith(".json")) continue;
					const meta = readJson(join(dir, file));
					if (!meta || meta.status === "running" || !meta.endedAt) continue;
					if (Date.parse(meta.endedAt) > cutoff) continue;
					await rm(join(dir, file), { force: true });
					await rm(meta.logPath, { force: true });
				}
				if (safeReaddir(dir).length === 0)
					await rm(dir, { recursive: true, force: true });
			} catch (error) {
				console.warn(`[agent-jobs] Could not clean up ${dir}:`, error);
			}
		}
	}

	list(input: {
		sessionId?: string;
		status: "running" | "all";
	}): AgentJobMeta[] {
		const sessions =
			input.sessionId === undefined
				? safeReaddir(this.options.rootDir)
				: [safeSegment(input.sessionId)];
		const byId = new Map<string, AgentJobMeta>();
		for (const session of sessions) {
			const dir = join(this.options.rootDir, session);
			for (const file of safeReaddir(dir)) {
				if (!file.endsWith(".json")) continue;
				const meta = readJson(join(dir, file));
				if (
					meta &&
					(input.sessionId === undefined || meta.sessionId === input.sessionId)
				)
					byId.set(liveKey(meta.sessionId, meta.jobId), meta);
			}
		}
		for (const job of this.live.values()) {
			if (
				input.sessionId === undefined ||
				job.meta.sessionId === input.sessionId
			)
				byId.set(liveKey(job.meta.sessionId, job.meta.jobId), job.meta);
		}
		return [...byId.values()]
			.filter((meta) => input.status === "all" || meta.status === "running")
			.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
	}

	stopAll(): void {
		for (const job of [...this.live.values()])
			this.kill(job.meta.sessionId, job.meta.jobId);
	}

	private finish(
		job: LiveJob,
		status: AgentJobStatus,
		exitCode: number | null,
	) {
		if (job.meta.status !== "running") return;
		const tail = job.lineDecoder.end();
		if (job.partialLine + tail !== "") this.matchLines(job, `${tail}\n`);
		if (job.matchTimer) clearTimeout(job.matchTimer);
		this.sendMatches(job, true);
		for (const timer of job.timers) clearInterval(timer);
		const endedAt = this.now();
		job.meta.status = status;
		job.meta.exitCode = exitCode;
		job.meta.endedAt = new Date(endedAt).toISOString();
		job.meta.bodyBytes = job.bodyBytes;
		this.writeRunningFor(job);
		writeSync(job.fd, padStatus(status), job.statusAt);
		const footer = formatJobFooter(
			exitCode,
			endedAt - Date.parse(job.meta.startedAt),
		);
		writeSync(job.fd, footer, job.headerBytes + job.bodyBytes);
		closeSync(job.fd);
		this.writeMeta(job.meta);
		this.live.delete(liveKey(job.meta.sessionId, job.meta.jobId));
		job.changed.emit("change");
		this.options.onFinish?.(job.meta);
		if (job.notifyExit) {
			const { jobId, sessionId, status: ended, exitCode: code } = job.meta;
			this.notify((notifier) =>
				notifier.exited({
					processId: jobId,
					sessionId,
					status: ended,
					exitCode: code,
				}),
			);
		}
	}

	private matchLines(job: LiveJob, text: string) {
		const pattern = job.linePattern;
		if (!pattern || text === "") return;
		const parts = (job.partialLine + text).split("\n");
		job.partialLine = (parts.pop() ?? "").slice(-MAX_CHUNK_BYTES);
		for (const line of parts) {
			if (job.pendingLines.length >= MAX_MATCHED_LINES) break;
			if (pattern.test(line))
				job.pendingLines.push(line.slice(0, MAX_MATCHED_LINE_CHARS));
		}
		this.sendMatches(job, false);
	}

	private sendMatches(job: LiveJob, now: boolean) {
		if (job.pendingLines.length === 0) return;
		const interval = this.options.matchIntervalMs ?? DEFAULT_MATCH_INTERVAL_MS;
		const wait = job.lastMatchAt + interval - this.now();
		if (!now && wait > 0) {
			if (job.matchTimer) return;
			job.matchTimer = setTimeout(() => {
				job.matchTimer = null;
				this.sendMatches(job, false);
			}, wait);
			unref(job.matchTimer);
			return;
		}
		const lines = job.pendingLines;
		job.pendingLines = [];
		job.lastMatchAt = this.now();
		const { jobId, sessionId } = job.meta;
		this.notify((notifier) =>
			notifier.matched({ processId: jobId, sessionId, lines }),
		);
	}

	/** Tests each new whole line once, so a wait does not read the log again on every chunk. */
	private lineScan(regex: LinePattern) {
		const decoder = new StringDecoder("utf8");
		let offset = 0;
		let partial = "";
		let matched = false;
		return (meta: AgentJobMeta, bodyBytes: number): boolean => {
			while (!matched && offset < bodyBytes) {
				const end = Math.min(bodyBytes, offset + MAX_CHUNK_BYTES);
				const lines = (
					partial + decoder.write(this.readBodyBytes(meta, offset, end))
				).split("\n");
				offset = end;
				partial = (lines.pop() ?? "").slice(-MAX_CHUNK_BYTES);
				matched = lines.some((line) => regex.test(line));
			}
			return matched || regex.test(partial);
		};
	}

	private notify(send: (notifier: JobNotifier) => void) {
		const notifier = this.options.notifier;
		if (!notifier) return;
		try {
			send(notifier);
		} catch (error) {
			console.warn("[exec-server] The job notifier failed:", error);
		}
	}

	private writeRunningFor(job: LiveJob) {
		const runningFor = this.now() - Date.parse(job.meta.startedAt);
		const value = String(runningFor).padEnd(JOB_LOG_FIELD_WIDTHS.runningForMs);
		writeSync(job.fd, value, job.runningForAt);
	}

	private readBody(meta: AgentJobMeta, from: number, to: number): string {
		return this.readBodyBytes(meta, from, to).toString("utf8");
	}

	private readBodyBytes(meta: AgentJobMeta, from: number, to: number): Buffer {
		if (to <= from || !existsSync(meta.logPath)) return Buffer.alloc(0);
		const headerBytes = this.headerBytesOf(meta);
		const fd = openSync(meta.logPath, "r");
		try {
			const buffer = Buffer.alloc(to - from);
			const read = readSync(fd, buffer, 0, buffer.length, headerBytes + from);
			return buffer.subarray(0, read);
		} finally {
			closeSync(fd);
		}
	}

	private headerBytesOf(meta: AgentJobMeta): number {
		const live = this.live.get(liveKey(meta.sessionId, meta.jobId));
		if (live) return live.headerBytes;
		return Buffer.byteLength(formatJobHeader(meta, 0).text);
	}

	private markInterruptedJobsLost(): void {
		for (const session of safeReaddir(this.options.rootDir)) {
			const dir = join(this.options.rootDir, session);
			for (const file of safeReaddir(dir)) {
				if (!file.endsWith(".json")) continue;
				const meta = readJson(join(dir, file));
				if (!meta || meta.status !== "running") continue;
				meta.status = "lost";
				meta.endedAt = new Date(this.now()).toISOString();
				if (existsSync(meta.logPath)) {
					const header = formatJobHeader(meta, 0);
					meta.bodyBytes = Math.max(
						0,
						statSync(meta.logPath).size - Buffer.byteLength(header.text),
					);
					const fd = openSync(meta.logPath, "r+");
					writeSync(fd, padStatus("lost"), header.statusAt);
					closeSync(fd);
				}
				this.writeMeta(meta);
			}
		}
	}

	private metaPath(sessionId: string, jobId: string): string {
		return join(this.options.rootDir, safeSegment(sessionId), `${jobId}.json`);
	}

	private readMeta(sessionId: string, jobId: string): AgentJobMeta | null {
		const meta = readJson(this.metaPath(sessionId, jobId));
		return meta?.sessionId === sessionId ? meta : null;
	}

	private writeMeta(meta: AgentJobMeta): void {
		writeFileSync(
			this.metaPath(meta.sessionId, meta.jobId),
			JSON.stringify(meta),
		);
	}
}

function liveKey(sessionId: string, jobId: string): string {
	return `${sessionId}\n${jobId}`;
}

function padStatus(status: AgentJobStatus): string {
	return status.padEnd(JOB_LOG_FIELD_WIDTHS.status);
}

function unref(timer: Timer): void {
	(timer as { unref?: () => void }).unref?.();
}

function signalGroup(pid: number, signal: NodeJS.Signals): void {
	try {
		process.kill(-pid, signal);
	} catch {}
}

function safeSegment(value: string): string {
	return value.replace(/[^A-Za-z0-9_-]/g, "_");
}

function safeReaddir(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

function readJson(path: string): AgentJobMeta | null {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as AgentJobMeta;
	} catch {
		return null;
	}
}
