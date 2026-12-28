import { createHash, randomUUID } from "node:crypto";
import { posix } from "node:path";
import {
	type ExecInput,
	HostCallError,
	type HostClient,
	type HostFeature,
	type HostJob,
	type JobOutput,
	type JobStatus,
	jobIdForCall,
} from "@superset_sh/harness/embed";
import {
	AGENT_FILES_SCRIPT,
	JOB_ENV,
	LIST_SCRIPT,
	MAX_WAIT_MS,
	MKDIR_SCRIPT,
	OUTPUT_SCRIPT,
	PREPARE_WRITE_SCRIPT,
	READDIR_SCRIPT,
	SCRIPT_INPUT_ENV,
	SCRIPT_INPUT_FILE_ENV,
	START_SCRIPT,
	STAT_SCRIPT,
	STATUS_SCRIPT,
	STOP_SCRIPT,
	STOP_SESSION_SCRIPT,
	WATCHER_SCRIPT,
} from "./utils/boxScripts/index.ts";

/** One provider's way into a running box: a Node script, and its files. */
export interface BoxCommands {
	/** Runs `node -e script` in the box's folder. A detached one returns once started and outlives the call. */
	run(input: {
		script: string;
		env: Record<string, string>;
		detached?: boolean;
		timeoutMs: number;
	}): Promise<{ exitCode: number | null; stdout: string; stderr: string }>;
	/** The file's bytes; null when it is not there. Of a file over `maxBytes`, only a start longer than that. */
	readFile(path: string, maxBytes: number): Promise<Uint8Array | null>;
	writeFile(path: string, bytes: Uint8Array): Promise<void>;
	/** Where things are in this box, when not where a real box has them. */
	dirs?: BoxDirs;
}

/** Where things are in the box. */
export interface BoxDirs {
	/** The Dev's folder on the Drive: commands start here, and relative paths start here. */
	agent: string;
	/** In the box's temp folder, gone with the box: each job's request, output and end, by session. */
	jobs: string;
	/** The box's own temp folder, gone with the box: each job's pids, stop request and untaken lines. */
	temp: string;
}

export const BOX_DIRS: BoxDirs = {
	agent: "/agent",
	jobs: "/tmp/dev-jobs/sessions",
	temp: "/tmp/dev-jobs",
};

/** A job as its box reports it, for the API: its status, a monitor's lines taken now, and its output's end when asked. */
export interface JobReport {
	status: JobStatus;
	exitCode: number | null;
	endedAt: string | null;
	lines: string[];
	/** A batch of lines was full: more may have matched in its window. */
	capped: boolean;
	/** Batches of matching lines not taken yet; 0 when this call took them. */
	pending: number;
	tail?: string;
}

export interface BoxClient extends HostClient {
	features(): Promise<ReadonlySet<HostFeature>>;
	list(input: {
		sessionId?: string;
		status?: "running" | "all";
	}): Promise<HostJob[]>;
	/** How a job stands, from its files in the box; null when the box has no such job. */
	jobStatus(input: {
		sessionId: string;
		jobId: string;
		take?: boolean;
		tailBytes?: number;
	}): Promise<JobReport | null>;
	/** The text of the files the Dev's prompt is made of, by path in its folder, and the ones too large to read. */
	agentFiles(input: {
		agentDir?: string;
		/** Without it, the rules of every chat. */
		chatId?: string;
		maxBytes: number;
		largest: number;
		maxSkills: number;
	}): Promise<{
		files: { path: string; content: string }[];
		tooLarge: { path: string; size: number }[];
	}>;
	/** Stops the session's running jobs except `except`; the ids it stopped. */
	stopSession(input: {
		sessionId: string;
		except: string[];
	}): Promise<string[]>;
}

export interface BoxClientOptions {
	/** The box, opened on the first call, and again after a call that did not reach it. A box that is down throws. */
	box: () => Promise<BoxCommands>;
	dirs?: BoxDirs;
	/** Every command's env on top of the box's: the turn's. */
	env?: Record<string, string>;
	/** One command's own env on top of `env`, made as it starts, from how long it may run. */
	commandEnv?: (command: {
		maxRuntimeMs: number;
	}) => Promise<Record<string, string>>;
	/** Where a job's watcher reports its end and its matched lines. Without it, a job reports nothing. */
	apiUrl?: string;
	/** The largest file a read returns; MAX_READ_BYTES by default. */
	maxReadBytes?: number;
	/** Runs once for each opened box, before the first call, with the client itself. A failure fails that call; the next call tries again. */
	prepare?: (client: BoxClient) => Promise<void>;
}

/** A command line holds at most 128 KiB per argument; a larger input goes as a file. */
const ENV_INPUT_MAX = 64 * 1024;
/** What one call may take on top of its own wait: starting Node in the box and the round trip. */
const CALL_SLACK_MS = 30_000;
const DEFAULT_MAX_RUNTIME_MS = 6 * 60 * 60_000;
/** The largest file a read returns. */
export const MAX_READ_BYTES = 25 * 1024 * 1024;
const FEATURES: ReadonlySet<HostFeature> = new Set(["env", "notify", "list"]);

/** pdev's bash sends `<session>:<call>` as the call id; the Dev's own bash sends the call id alone. */
const callKey = (sessionId: string, callId: string) =>
	callId.startsWith(`${sessionId}:`) ? callId : `${sessionId}:${callId}`;

/** The job id a call's command gets: a uuid from its session and call, so a retried call gets the same job. */
export function jobIdFor(sessionId: string, callId: string): string {
	const hex = createHash("sha256")
		.update(callKey(sessionId, callId))
		.digest("hex");
	const variant = ((Number.parseInt(hex[16] ?? "0", 16) & 0x3) | 0x8).toString(
		16,
	);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const failure = (code: string, message: string) =>
	new HostCallError(message, 200, code);

/**
 * pdev's host on a Dev's box, with no server in the box: each call runs one
 * Node script there through the box's provider, and files are read and
 * written directly. A background command is a detached watcher script that
 * reports its end, and a monitor's lines, to `apiUrl`.
 */
export function createBoxClient(options: BoxClientOptions): BoxClient {
	const turnEnv = options.env ?? {};
	let opened: Promise<BoxCommands> | undefined;
	let prepared: Promise<void> | undefined;

	const open = () => {
		opened ??= options.box();
		const pending = opened;
		pending.catch(() => {
			if (opened === pending) opened = undefined;
		});
		return pending;
	};

	const dirsOf = (box: BoxCommands) => options.dirs ?? box.dirs ?? BOX_DIRS;

	/** A call that does not reach the box fails, and the next call opens the box again: it may have been replaced. */
	async function reaching<T>(work: () => Promise<T>): Promise<T> {
		const used = opened;
		try {
			return await work();
		} catch (error) {
			if (error instanceof HostCallError) throw error;
			if (opened === used) {
				opened = undefined;
				prepared = undefined;
			}
			throw new HostCallError(
				error instanceof Error ? error.message : String(error),
				0,
				"offline",
			);
		}
	}

	async function runScript(
		script: string,
		input: Record<string, unknown>,
		opts: { waitMs?: number; env?: Record<string, string> } = {},
	): Promise<unknown> {
		const box = await reaching(open);
		const dirs = dirsOf(box);
		const body = JSON.stringify({ ...dirs, cwd: dirs.agent, ...input });
		const env: Record<string, string> = { ...opts.env };
		if (Buffer.byteLength(body) <= ENV_INPUT_MAX) env[SCRIPT_INPUT_ENV] = body;
		else {
			const file = `${dirs.temp}/input-${randomUUID()}.json`;
			await reaching(() => box.writeFile(file, Buffer.from(body)));
			env[SCRIPT_INPUT_FILE_ENV] = file;
		}
		const ran = await reaching(() =>
			box.run({
				script,
				env,
				timeoutMs: (opts.waitMs ?? 0) + CALL_SLACK_MS,
			}),
		);
		const line = ran.stdout.trim().split("\n").at(-1) ?? "";
		let out: { result?: unknown; error?: { code: string; message: string } };
		try {
			out = JSON.parse(line);
		} catch {
			throw failure(
				"INTERNAL",
				`The box's answer was not JSON (exit code ${ran.exitCode}): ${(ran.stderr || ran.stdout).slice(0, 500)}`,
			);
		}
		if (out.error) throw failure(out.error.code, out.error.message);
		return out.result;
	}

	const stat: HostClient["stat"] = async ({ path }) =>
		(await runScript(STAT_SCRIPT, { path })) as Awaited<
			ReturnType<HostClient["stat"]>
		>;

	async function readFile({
		path,
		maxBytes = options.maxReadBytes ?? MAX_READ_BYTES,
	}: {
		path: string;
		maxBytes?: number;
	}) {
		const box = await reaching(open);
		const file = posix.resolve(dirsOf(box).agent, path.trim());
		let bytes: Uint8Array | null;
		try {
			bytes = await box.readFile(file, maxBytes);
		} catch (error) {
			const info = await stat({ path: file });
			if (info.exists && info.isDirectory)
				throw failure("BAD_REQUEST", `${file} is a directory.`);
			if (!info.exists) throw failure("NOT_FOUND", `${file} does not exist.`);
			throw new HostCallError(
				error instanceof Error ? error.message : String(error),
				0,
				"offline",
			);
		}
		if (!bytes) throw failure("NOT_FOUND", `${file} does not exist.`);
		if (bytes.length > maxBytes)
			throw failure(
				"PAYLOAD_TOO_LARGE",
				`${file} is over the ${maxBytes} byte limit.`,
			);
		return {
			base64: Buffer.from(bytes).toString("base64"),
			size: bytes.length,
		};
	}

	async function writeFile(input: {
		path: string;
		base64: string;
		createParents?: boolean;
	}) {
		const { path } = (await runScript(PREPARE_WRITE_SCRIPT, {
			path: input.path,
			createParents: input.createParents ?? true,
		})) as { path: string };
		const bytes = Buffer.from(input.base64, "base64");
		const box = await reaching(open);
		await reaching(() => box.writeFile(path, bytes));
		return { size: bytes.length };
	}

	async function exec(input: ExecInput) {
		const jobId = jobIdFor(input.sessionId, input.callId);
		const maxRuntimeMs = input.maxRuntimeMs ?? DEFAULT_MAX_RUNTIME_MS;
		const started = (await runScript(START_SCRIPT, {
			jobId,
			alias: jobIdForCall(callKey(input.sessionId, input.callId)),
			sessionId: input.sessionId,
			command: input.command,
			...(input.description ? { description: input.description } : {}),
			maxRuntimeMs,
			notify: input.notify ?? {},
			...(options.apiUrl ? { apiUrl: options.apiUrl } : {}),
		})) as { launch: boolean; status: JobStatus; logPath: string };
		if (started.launch) {
			const box = await reaching(open);
			const commandEnv = await options.commandEnv?.({ maxRuntimeMs });
			await reaching(() =>
				box.run({
					script: WATCHER_SCRIPT,
					env: {
						[SCRIPT_INPUT_ENV]: JSON.stringify({
							...dirsOf(box),
							sessionId: input.sessionId,
							jobId,
						}),
						[JOB_ENV]: JSON.stringify({
							...turnEnv,
							...commandEnv,
							...input.env,
						}),
					},
					detached: true,
					timeoutMs: CALL_SLACK_MS,
				}),
			);
		}
		return {
			jobId,
			status: started.status,
			pid: null,
			logPath: started.logPath,
		};
	}

	const raw: BoxClient = {
		exec,
		output: async (input) => {
			const waitMs = Math.min(Math.max(0, input.waitMs), MAX_WAIT_MS);
			return (await runScript(
				OUTPUT_SCRIPT,
				{ ...input, waitMs },
				{ waitMs },
			)) as JobOutput;
		},
		kill: async (input) =>
			(await runScript(STOP_SCRIPT, input)) as { status: JobStatus },
		readFile,
		writeFile,
		mkdir: async ({ path }) =>
			(await runScript(MKDIR_SCRIPT, { path })) as { ok: true },
		stat,
		readdir: async ({ path }) =>
			(await runScript(READDIR_SCRIPT, { path })) as {
				name: string;
				isDirectory: boolean;
			}[],
		features: async () => FEATURES,
		list: async (input) =>
			(await runScript(LIST_SCRIPT, {
				...(input.sessionId ? { sessionId: input.sessionId } : {}),
				status: input.status ?? "all",
			})) as HostJob[],
		jobStatus: async (input) =>
			(await runScript(STATUS_SCRIPT, input)) as JobReport | null,
		agentFiles: async (input) =>
			(await runScript(AGENT_FILES_SCRIPT, input)) as Awaited<
				ReturnType<BoxClient["agentFiles"]>
			>,
		stopSession: async (input) =>
			(await runScript(STOP_SESSION_SCRIPT, input)) as string[],
	};

	if (!options.prepare) return raw;
	const prepare = options.prepare;
	const ready = () => {
		prepared ??= prepare(raw);
		const pending = prepared;
		pending.catch(() => {
			if (prepared === pending) prepared = undefined;
		});
		return pending;
	};
	const after =
		<A extends unknown[], R>(call: (...args: A) => Promise<R>) =>
		async (...args: A) => {
			await ready();
			return call(...args);
		};
	return {
		exec: after(raw.exec),
		output: after(raw.output),
		kill: after(raw.kill),
		readFile: after(raw.readFile),
		writeFile: after(raw.writeFile),
		mkdir: after(raw.mkdir),
		stat: after(raw.stat),
		readdir: after(raw.readdir),
		features: raw.features,
		list: after(raw.list),
		jobStatus: after(raw.jobStatus),
		agentFiles: after(raw.agentFiles),
		stopSession: after(raw.stopSession),
	};
}
