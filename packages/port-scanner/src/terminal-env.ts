import { readFile } from "node:fs/promises";
import os from "node:os";
import { EXEC_TIMEOUT_MS, psCommand, runTolerant } from "./exec.ts";
import {
	createLimiter,
	pickEnvValue,
	readEnvValuesLinuxProcfs,
} from "./procfs.ts";

/**
 * Environment keys that carry the owning terminal's id, in priority order.
 * host-service PTYs set SUPERSET_TERMINAL_ID; the desktop's own PTY path sets
 * SUPERSET_PANE_ID with the same value it registers the session under.
 */
export const TERMINAL_ID_ENV_KEYS = [
	"SUPERSET_TERMINAL_ID",
	"SUPERSET_PANE_ID",
] as const;

/** `ps -p` takes a comma list; keep each invocation's argv comfortably short. */
const PS_PID_BATCH = 200;

/**
 * Read the owning terminal id from each process's environment.
 *
 * Every terminal's shell is spawned with SUPERSET_TERMINAL_ID, and every
 * descendant inherits it — including servers that agents such as Claude Code
 * or Codex start in the background with a new session (setsid) and that are
 * reparented to PID 1 once their wrapper shell exits. Walking the ppid tree
 * from the shell loses those; the environment does not.
 *
 * Every requested pid is present in the result. null means the process has no
 * such variable or its environment can't be read: another user's process, or
 * on macOS a process that overwrote its argv area to set a title (Node's
 * `process.title`, zsh), which `ps -E` then can't decode. Callers propagate
 * ids from ancestors to cover the latter.
 */
export async function readTerminalIdsFromEnv(
	pids: number[],
	signal?: AbortSignal,
): Promise<Map<number, string | null>> {
	return readProcessEnv(pids, TERMINAL_ID_ENV_KEYS, signal);
}

async function readProcessEnv(
	pids: number[],
	keys: readonly string[],
	signal?: AbortSignal,
	commands?: Map<number, string>,
): Promise<Map<number, string | null>> {
	const values = new Map<number, string | null>();
	if (pids.length === 0) return values;

	const platform = os.platform();
	// A failed snapshot is not evidence that every detached server exited.
	// Let the manager preserve its last successful result and retry the scan.
	let read: Map<number, string | null>;
	try {
		read =
			platform === "linux"
				? await readEnvValuesLinuxProcfs(pids, keys, signal)
				: platform === "darwin"
					? await readEnvDarwin(pids, keys, signal, commands)
					: new Map<number, string | null>();
	} catch {
		// execFile errors can carry stdout containing complete environments.
		// Never let those values reach the manager's error logger.
		signal?.throwIfAborted();
		throw new Error("Process environment inspection failed");
	}

	for (const pid of pids) values.set(pid, read.get(pid) ?? null);
	return values;
}

async function readEnvDarwin(
	pids: number[],
	keys: readonly string[],
	signal?: AbortSignal,
	observedCommands?: Map<number, string>,
): Promise<Map<number, string | null>> {
	// -E: append the environment to the command column
	// -ww: unlimited width so nothing is truncated
	// -o pid=,command=: no header
	const options = {
		maxBuffer: 64 * 1024 * 1024,
		timeout: EXEC_TIMEOUT_MS,
		signal,
	};
	const values = new Map<number, string | null>();
	for (let i = 0; i < pids.length; i += PS_PID_BATCH) {
		const batch = pids.slice(i, i + PS_PID_BATCH);
		const commands = await runTolerant(
			psCommand(),
			["-ww", "-o", "pid=,command=", "-p", batch.join(",")],
			options,
		);
		const output = await runTolerant(
			psCommand(),
			["-Eww", "-o", "pid=,command=", "-p", batch.join(",")],
			options,
		);
		for (const [pid, value] of parsePsEnvOutput(
			output,
			commands,
			keys,
			observedCommands,
		)) {
			values.set(pid, value);
		}
	}
	return values;
}

/**
 * Strip the separately observed argv before inspecting `ps -Eww`'s appended
 * environment. Arguments can mention terminal IDs without owning a terminal.
 * If the observed argv prefix does not match, fail closed for that PID. This is a best-effort
 * attribution hint, not a security boundary: ps does not escape environment values.
 */
export function parsePsEnvOutput(
	output: string,
	commandOutput: string,
	keys: readonly string[] = TERMINAL_ID_ENV_KEYS,
	commands = new Map<number, string>(),
): Map<number, string | null> {
	for (const line of commandOutput.split("\n")) {
		const match = line.match(/^\s*(\d+)\s+(.*)$/);
		if (match?.[1] && match[2]) {
			commands.set(Number(match[1]), match[2]);
		}
	}
	const values = new Map<number, string | null>();
	for (const line of output.split("\n")) {
		const match = line.match(/^\s*(\d+)\s+(.*)$/);
		if (!match) continue;
		const pidStr = match[1];
		const rest = match[2];
		if (pidStr === undefined || rest === undefined) continue;
		const pid = Number.parseInt(pidStr, 10);
		const command = commands.get(pid);
		const environment =
			command && rest.startsWith(`${command} `)
				? rest.slice(command.length + 1)
				: "";
		values.set(pid, pickEnvValue(environment.split(/\s+/), keys));
	}
	return values;
}

export async function readLaunchIds(
	pids: number[],
	signal: AbortSignal,
	commands: Map<number, string>,
) {
	return readProcessEnv(
		pids,
		["SUPERSET_AGENT_PROCESS_ID", "SUPERSET_AGENT_LAUNCH_ID"],
		signal,
		commands,
	);
}

async function readProcFields(
	pids: number[],
	field: "stat" | "cmdline",
	signal: AbortSignal,
) {
	const values = new Map<number, string>();
	const limit = createLimiter(64);
	await Promise.all(
		pids.map((pid) =>
			limit(async () => {
				try {
					const content = await readFile(`/proc/${pid}/${field}`, {
						encoding: "utf8",
						signal,
					});
					values.set(pid, content);
				} catch {
					signal.throwIfAborted();
				}
			}),
		),
	);
	return values;
}

async function readPsField(
	pids: number[],
	field: "comm" | "lstart",
	signal: AbortSignal,
) {
	const batches: string[] = [];
	try {
		for (let i = 0; i < pids.length; i += PS_PID_BATCH) {
			const batch = pids.slice(i, i + PS_PID_BATCH);
			batches.push(
				await runTolerant(
					psCommand(),
					["-ww", "-o", `pid=,${field}=`, "-p", batch.join(",")],
					{
						...(field === "lstart" ? { env: { LC_ALL: "C", TZ: "UTC0" } } : {}),
						signal,
						timeout: EXEC_TIMEOUT_MS,
						maxBuffer: 1024 * 1024,
					},
				),
			);
		}
	} catch {
		signal.throwIfAborted();
		throw new Error("Process metadata inspection failed");
	}
	return batches.join("\n");
}

export async function readStartTokens(pids: number[], signal: AbortSignal) {
	const tokens = new Map<number, string>();
	if (process.platform === "linux") {
		for (const [pid, stat] of await readProcFields(pids, "stat", signal)) {
			// Field 22 is boot-relative. Field 2 can contain spaces and parentheses.
			const ticks = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
			if (ticks) tokens.set(pid, ticks);
		}
	} else if (process.platform === "darwin" && pids.length) {
		const output = await readPsField(pids, "lstart", signal);
		for (const line of output.split("\n")) {
			const match = line.match(/^\s*(\d+)\s+(.+)$/);
			if (match?.[2]) tokens.set(Number(match[1]), match[2].replace(/\s/g, ""));
		}
	}
	return tokens;
}

export interface LaunchCommand {
	executable: string;
	args: string | string[];
}

// macOS ps flattens argv, including spaces in executable paths. comm must
// be the last column to get the full path even with -ww.
export function parsePsArguments(
	output: string,
	commands: Map<number, string>,
) {
	const args = new Map<number, LaunchCommand>();
	for (const line of output.split("\n")) {
		const match = line.match(/^\s*(\d+)\s+(.+)$/);
		if (!match?.[2]) continue;
		const pid = Number(match[1]);
		const executable = match[2];
		const command = commands.get(pid);
		if (command === executable || command?.startsWith(`${executable} `))
			args.set(pid, { executable, args: command.slice(executable.length + 1) });
	}
	return args;
}

export async function readArguments(
	pids: number[],
	commands: Map<number, string>,
	signal: AbortSignal,
) {
	const args = new Map<number, LaunchCommand>();
	if (process.platform === "linux") {
		for (const [pid, command] of await readProcFields(
			pids,
			"cmdline",
			signal,
		)) {
			const [executable, ...values] = command.replace(/\0$/, "").split("\0");
			if (executable) args.set(pid, { executable, args: values });
		}
	} else if (process.platform === "darwin" && pids.length) {
		return parsePsArguments(await readPsField(pids, "comm", signal), commands);
	}
	return args;
}
