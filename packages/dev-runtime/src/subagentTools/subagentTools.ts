import { randomUUID } from "node:crypto";
import {
	createRemoteTools,
	type HostClient,
	type ToolDefinition,
} from "@superset_sh/harness/embed";
import { Type } from "typebox";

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

/** Runs a command in the box to its end, with no shell features beyond what `command` spells. */
export async function runInBox(
	box: HostClient,
	sessionId: string,
	command: string,
	signal?: AbortSignal,
): Promise<{ code: number; output: string }> {
	const job = await box.exec({ callId: randomUUID(), sessionId, command });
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
		output += read.chunk;
		offset = read.nextOffset;
		if (read.status !== "running" && read.chunk === "")
			return { code: read.exitCode ?? 1, output };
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
	["triggers"],
];

/** Why a helper may not run `dev <args>`, or null when it may. */
export function refuseCommand(args: string[]): string | null {
	const allowed = READ_COMMANDS.some((prefix) =>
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
 * A helper's `dev`: the box's CLI, each word quoted, limited to the read commands. Helpers get no bash, so this is
 * the only way they reach the CLI, and nothing they run can post in the chat.
 */
export function devTool(box: HostClient, sessionId: string): ToolDefinition {
	const tool: ToolDefinition<typeof DevParams> = {
		name: "dev",
		label: "dev",
		description: `Read from the chat you're working for with the dev CLI: ${READ_COMMANDS.map((c) => c.join(" ")).join(", ")}. Pass the command as words, e.g. ["task", "list", "--assignee", "me"].`,
		promptSnippet:
			"Read the chat's messages, people, tasks, files and your triggers",
		parameters: DevParams,
		async execute(_toolCallId, params, signal) {
			const refused = refuseCommand(params.args);
			if (refused) throw new Error(refused);
			const { code, output } = await runInBox(
				box,
				sessionId,
				`dev ${params.args.map(shellQuote).join(" ")} 2>&1`,
				signal,
			);
			if (code !== 0)
				throw new Error(output.trim() || `dev exited with ${code}`);
			return {
				content: [{ type: "text", text: output.trim() || "(no output)" }],
				details: undefined,
			};
		},
	};
	return tool as unknown as ToolDefinition;
}
