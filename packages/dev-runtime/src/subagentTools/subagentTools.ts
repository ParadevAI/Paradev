import { randomUUID } from "node:crypto";
import {
	createRemoteTools,
	DEFAULT_MAX_BYTES,
	DEFAULT_MAX_LINES,
	type HostClient,
	type ToolDefinition,
	truncateTail,
} from "@superset_sh/harness/embed";
import { Type } from "typebox";
import type { BackgroundHost } from "../background/index.ts";
import {
	backgroundTools,
	type CommandLimits,
} from "../backgroundTools/index.ts";

/** Where a helper may look and where it may write, in the box. Paths outside them are refused, symlinks resolved. */
export interface SubagentFolders {
	/** Its working folder, which relative paths start from; always readable and writable. */
	scratch: string;
	/** More folders it may read (never write). */
	read: string[];
}

/** The helper tools a type may name; `mcp` (its apps) is given apart. */
export const FILE_TOOLS = ["read", "ls", "grep", "write", "edit"];

const READ_WAIT_MS = 20_000;

/** How long a helper's `dev` command may run: its token lasts no longer. */
export const DEV_COMMAND_MS = 60_000;
const PATH_CHECK_MS = 30_000;

/** Runs a command in the box to its end or its limit and returns the end of its output, with no shell features beyond what `command` spells. */
export async function runInBox(
	box: HostClient,
	sessionId: string,
	command: string,
	opts: { maxRuntimeMs: number; signal?: AbortSignal },
): Promise<{ code: number; output: string; timedOut: boolean }> {
	const { signal } = opts;
	const job = await box.exec({
		callId: randomUUID(),
		sessionId,
		command,
		maxRuntimeMs: opts.maxRuntimeMs,
	});
	let output = "";
	let offset = 0;
	for (;;) {
		if (signal?.aborted) {
			await box.kill({ sessionId, jobId: job.jobId }).catch(() => {});
			throw new Error("Stopped: the turn was cancelled");
		}
		const read = await box.output({
			sessionId,
			jobId: job.jobId,
			fromOffset: offset,
			waitMs: READ_WAIT_MS,
		});
		output = (output + read.chunk).slice(-4 * DEFAULT_MAX_BYTES);
		offset = read.nextOffset;
		if (read.status !== "running" && read.chunk === "")
			return {
				code: read.exitCode ?? 1,
				output,
				timedOut: read.status === "timed_out",
			};
	}
}

export const shellQuote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

/** Each path with symlinks resolved; a path that doesn't exist yet resolves through its nearest existing parent. */
const REAL_PATHS = `const f=require("fs"),p=require("path");for(const a of process.argv.slice(1)){let x=p.resolve(a);const r=[];while(!f.existsSync(x)){const d=p.dirname(x);if(d===x)break;r.unshift(p.basename(x));x=d}console.log(JSON.stringify(p.join(f.existsSync(x)?f.realpathSync(x):x,...r)))}`;

async function realPaths(
	box: HostClient,
	sessionId: string,
	paths: string[],
): Promise<string[]> {
	const { code, output } = await runInBox(
		box,
		sessionId,
		`node -e ${shellQuote(REAL_PATHS)} ${paths.map(shellQuote).join(" ")}`,
		{ maxRuntimeMs: PATH_CHECK_MS },
	);
	const lines = output.trim().split("\n");
	if (code !== 0 || lines.length !== paths.length)
		throw new Error(`Could not check the path: ${output.trim()}`);
	return lines.map((line) => JSON.parse(line) as string);
}

function inside(path: string, roots: string[]): boolean {
	return roots.some((root) => {
		const base = root.replace(/\/+$/, "");
		return path === base || path.startsWith(`${base}/`);
	});
}

/**
 * The box with its file calls confined: each path is resolved in the box (symlinks followed) and refused unless it
 * is in the allowed folders. Checking the resolved path, rather than the tool's argument, means no spelling of a path
 * gets around it. Writes go only to the scratch folder.
 */
export function confinedBox(
	box: HostClient,
	sessionId: string,
	folders: SubagentFolders,
): HostClient {
	const readable = [folders.scratch, ...folders.read];
	const check = async (
		path: string,
		roots: string[],
		verb: "read" | "write",
	) => {
		const [real, ...realRoots] = await realPaths(box, sessionId, [
			path,
			...roots,
		]);
		if (!real || !inside(real, realRoots))
			throw new Error(
				`A helper may not ${verb} ${path}: only ${roots.join(", ")}`,
			);
	};
	return {
		...box,
		readFile: async (input) => {
			await check(input.path, readable, "read");
			return box.readFile(input);
		},
		stat: async (input) => {
			await check(input.path, readable, "read");
			return box.stat(input);
		},
		readdir: async (input) => {
			await check(input.path, readable, "read");
			return box.readdir(input);
		},
		writeFile: async (input) => {
			await check(input.path, [folders.scratch], "write");
			return box.writeFile(input);
		},
		mkdir: async (input) => {
			await check(input.path, [folders.scratch], "write");
			return box.mkdir(input);
		},
	};
}

/**
 * pdev's file tools on the box, confined to the helper's folders (see `confinedBox`). `grep` checks its search path
 * the same way, and ripgrep doesn't follow the symlinks below it.
 */
export function fileTools(
	box: HostClient,
	sessionId: string,
	folders: SubagentFolders,
	names: string[],
): ToolDefinition[] {
	const tools = createRemoteTools(
		confinedBox(box, sessionId, folders),
		folders.scratch,
		() => sessionId,
	);
	return tools.filter((tool) => names.includes(tool.name));
}

/**
 * The `dev` commands a helper may run: reading the chat, its people, tasks and files. Everything that acts in the
 * chat (`reply`, `ask`, `task add` and every other change, `file share` and `get`) is the Dev's own, decided from
 * what the helper returns.
 */
const READ_COMMANDS = [
	["chat", "read"],
	["members"],
	["task", "list"],
	["task", "show"],
	["file", "list"],
	["trigger", "apps"],
	["trigger", "list"],
	["trigger", "events"],
	["trigger", "event"],
];

/** Allowed but not named to a helper: threads may be off, or the turn may be in one, and the API then refuses them. */
const THREAD_READS = [
	["thread", "list"],
	["thread", "read"],
];

/** Why a helper may not run `dev <args>`, or null when it may. */
export function refuseCommand(args: string[]): string | null {
	const allowed = [...READ_COMMANDS, ...THREAD_READS].some((prefix) =>
		prefix.every((word, i) => args[i] === word),
	);
	if (!allowed) {
		return `A helper can only read with dev (${READ_COMMANDS.map((c) => c.join(" ")).join(", ")}). Replying, asking other Devs and changing tasks are for the Dev you work for: put what should happen in your result.`;
	}
	return null;
}

const DevParams = Type.Object({
	args: Type.Array(Type.String(), {
		description:
			'The command\'s words and options, e.g. ["task", "show", "<id>"] or ["chat", "read", "--limit", "20"]',
	}),
});

/**
 * A helper's `dev`: the box's CLI, each word quoted, limited to the read commands, within DEV_COMMAND_MS. The API
 * refuses a helper's token on every route that posts or changes, so `dev` run from its `bash` cannot either.
 */
export function devTool(box: HostClient, sessionId: string): ToolDefinition {
	const tool: ToolDefinition<typeof DevParams> = {
		name: "dev",
		label: "dev",
		description: `Read from the chat you're working for with the dev CLI: ${READ_COMMANDS.map((c) => c.join(" ")).join(", ")}. Pass the command as words, e.g. ["task", "list", "--assignee", "me"].`,
		promptSnippet: "Read the chat's messages, people, tasks and files",
		parameters: DevParams,
		async execute(_toolCallId, params, signal) {
			const refused = refuseCommand(params.args);
			if (refused) throw new Error(refused);
			const { code, output, timedOut } = await runInBox(
				box,
				sessionId,
				`dev ${params.args.map(shellQuote).join(" ")} 2>&1`,
				{ maxRuntimeMs: DEV_COMMAND_MS, ...(signal ? { signal } : {}) },
			);
			if (timedOut)
				throw new Error(
					`dev took longer than ${DEV_COMMAND_MS / 1000} s and was stopped.`,
				);
			const end = truncateTail(output.trim(), {
				maxLines: DEFAULT_MAX_LINES,
				maxBytes: DEFAULT_MAX_BYTES,
			});
			const said = end.truncated
				? `(Only the end of a long output. Ask for less to see the rest.)\n${end.content}`
				: end.content;
			if (code !== 0) throw new Error(said || `dev exited with ${code}`);
			return {
				content: [{ type: "text", text: said || "(no output)" }],
				details: undefined,
			};
		},
	};
	return tool as unknown as ToolDefinition;
}

/** A helper has no background work: its `bash` never reaches this. */
const NO_BACKGROUND_HOST: BackgroundHost = {
	start: async () => false,
	stop: async () => undefined,
	get: async () => undefined,
	inChat: async () => [],
	running: async () => 0,
};

const HELPER_NO_BACKGROUND =
	"A helper can't run commands in the background: run it here, within its timeout (at most 10 min), or put in your result what the Dev should start.";

export interface HelperBashOptions {
	box: HostClient;
	sessionId: string;
	/** The helper's working folder, where each command starts. */
	cwd: string;
	limits?: Partial<CommandLimits>;
	/** How long the step and the run have left: a command waits no longer. */
	stepLeftMs?: () => number;
}

/**
 * A helper's `bash`: the Dev's foreground `bash` (the same timeouts and output limits, stopped past its timeout) in
 * the Dev's box, starting in the helper's working folder. It never runs a command in the background.
 */
export function helperBash(opts: HelperBashOptions): ToolDefinition {
	const [bash] = backgroundTools({
		box: opts.box,
		sessionId: opts.sessionId,
		background: NO_BACKGROUND_HOST,
		canBackground: false,
		outputFile: () => "",
		...(opts.limits ? { limits: opts.limits } : {}),
		...(opts.stepLeftMs ? { stepLeftMs: opts.stepLeftMs } : {}),
	});
	if (!bash) throw new Error("no bash tool");
	const folder = shellQuote(opts.cwd);
	return {
		...bash,
		description: `Run a bash command in the Dev's box, starting in your working folder ${opts.cwd}, with the \`dev\` CLI's read commands. It returns its output (the tail of a long one); one that outlasts its timeout is stopped. You can't run commands in the background.`,
		promptSnippet: "Run bash commands in the Dev's box",
		async execute(toolCallId, params, signal, onUpdate, ctx) {
			const input = params as {
				command: string;
				run_in_background?: boolean;
				description?: string;
			};
			if (input.run_in_background) throw new Error(HELPER_NO_BACKGROUND);
			const description =
				input.description?.trim() ||
				(input.command.trim().split("\n")[0] ?? "").slice(0, 60);
			return bash.execute(
				toolCallId,
				{
					...input,
					description,
					command: `mkdir -p ${folder} && cd ${folder} || exit 1\n${input.command}`,
				} as never,
				signal,
				onUpdate,
				ctx,
			);
		},
	};
}
