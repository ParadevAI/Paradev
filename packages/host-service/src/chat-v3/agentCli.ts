import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import {
	isExecutableFile,
	meetsMinVersion,
	parseAgentVersion,
	resolveAgentBinary,
} from "@superset/agent-setup/agent-binary";
import { getBinDir } from "@superset/agent-setup/paths";
import { awaitSandboxCheckout } from "../runtime/sandbox-checkout";
import { UNGATED_VERSION } from "./acpCatalogue";

const execFileAsync = promisify(execFile);

const VERSION_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 60_000;

export type AgentCli = {
	command: string;
	version: string;
	env: NodeJS.ProcessEnv;
};

const WIN32_DIRECT_EXEC_EXTENSIONS = [".exe", ".com"];

function candidateNames(binary: string): string[] {
	if (process.platform !== "win32") return [binary];
	return WIN32_DIRECT_EXEC_EXTENSIONS.map((ext) => binary + ext);
}

export function findOnPath(
	binary: string,
	env: NodeJS.ProcessEnv,
): string | null {
	for (const dir of (env.PATH ?? "").split(delimiter)) {
		if (!dir) continue;
		for (const name of candidateNames(binary)) {
			if (isExecutableFile(join(dir, name))) return join(dir, name);
		}
	}
	return null;
}

function supersetWrapper(binary: string): string | null {
	if (process.platform === "win32") return null;
	const wrapper = join(getBinDir(), binary);
	return isExecutableFile(wrapper) ? wrapper : null;
}

/** The wrapper when there is one: it finds the agent the same way, then adds hooks. */
export function agentCliCommand(
	binary: string,
	env: NodeJS.ProcessEnv,
): string {
	return (
		supersetWrapper(binary) ??
		resolveAgentBinary(binary, env.PATH ?? "")?.path ??
		binary
	);
}

export function chatAgentCommand(
	harness: string,
	command: string,
	claudeSdkBinary = process.env.SUPERSET_CHAT_V3_CLAUDE_BIN,
): string {
	return harness === "claude-code" ? (claudeSdkBinary ?? command) : command;
}

type ExecutableStamp = {
	mtimeMs: number;
	size: number;
	ino: number;
};

type CachedProbe = ExecutableStamp & {
	at: number;
	version: string;
};

const cache = new Map<string, CachedProbe>();

function executableStamp(command: string): ExecutableStamp | null {
	try {
		const info = statSync(command);
		return { mtimeMs: info.mtimeMs, size: info.size, ino: info.ino };
	} catch {
		return null;
	}
}

function cacheKey(
	command: string,
	verify?: { args: string[]; match: RegExp },
): string {
	return verify
		? `${command}\0${verify.args.join("\0")}\0${verify.match.source}/${verify.match.flags}`
		: command;
}

export type ExecAgentFile = (
	file: string,
	args: readonly string[],
	options: {
		env: NodeJS.ProcessEnv;
		timeout: number;
		signal?: AbortSignal;
	},
) => Promise<{ stdout: string; stderr: string }>;

async function probeVersion(
	command: string,
	env: NodeJS.ProcessEnv,
	verify?: { args: string[]; match: RegExp },
	signal?: AbortSignal,
	run: ExecAgentFile = execFileAsync,
): Promise<{ version: string | null; stamp: ExecutableStamp | null }> {
	const key = cacheKey(command, verify);
	const stamp = executableStamp(command);
	const hit = cache.get(key);
	if (
		hit &&
		stamp &&
		Date.now() - hit.at < CACHE_TTL_MS &&
		hit.mtimeMs === stamp.mtimeMs &&
		hit.size === stamp.size &&
		hit.ino === stamp.ino
	) {
		return { version: hit.version, stamp };
	}
	let version: string | null = null;
	try {
		const { stdout, stderr } = await run(command, ["--version"], {
			env,
			timeout: VERSION_TIMEOUT_MS,
			signal,
		});
		version = parseAgentVersion(stdout) ?? parseAgentVersion(stderr);
	} catch {
		return { version: null, stamp };
	}
	if (version && verify) {
		try {
			const probe = await run(command, verify.args, {
				env,
				timeout: VERSION_TIMEOUT_MS,
				signal,
			});
			if (!verify.match.test(`${probe.stdout}\n${probe.stderr}`)) {
				return { version: null, stamp };
			}
		} catch (error) {
			const execError = error as NodeJS.ErrnoException & {
				killed?: boolean;
				stdout?: string;
				stderr?: string;
			};
			if (signal?.aborted || execError.name === "AbortError") {
				throw error;
			}
			if (execError.killed) {
				throw new Error(
					`${command} ${verify.args.join(" ")} timed out while verifying the CLI.`,
				);
			}
			if (
				!verify.match.test(
					`${execError.stdout ?? ""}\n${execError.stderr ?? ""}`,
				)
			) {
				return { version: null, stamp };
			}
		}
	}
	return { version, stamp };
}

export function clearAgentCliCache(): void {
	cache.clear();
}

export function agentCliUnsupported(options: {
	binary: string;
	minVersion: string;
	found: string | null;
	install?: string;
	upgrade?: string;
}): string {
	const wanted =
		UNGATED_VERSION === options.minVersion
			? ""
			: ` ${options.minVersion} or newer`;
	if (!options.found) {
		const command = options.install ?? options.upgrade;
		const install = command ? ` Install with: ${command}` : "";
		return (
			`${options.binary} was not found, so this chat cannot start. Install` +
			` ${options.binary}${wanted} and make sure it is on your PATH.${install}`
		);
	}
	const upgrade = options.upgrade ? ` Upgrade with: ${options.upgrade}` : "";
	return `${options.binary} ${options.minVersion} or newer is needed for chat, and ${options.found} is installed.${upgrade}`;
}

export async function resolveAgentCli(options: {
	binary: string;
	minVersion: string;
	install?: string;
	upgrade?: string;
	verify?: { args: string[]; match: RegExp };
	env: () => Promise<NodeJS.ProcessEnv>;
	signal?: AbortSignal;
	execFile?: ExecAgentFile;
}): Promise<AgentCli> {
	await awaitSandboxCheckout();
	const env = await options.env();
	options.signal?.throwIfAborted();
	const command = agentCliCommand(options.binary, env);
	const { version: found, stamp } = await probeVersion(
		command,
		env,
		options.verify,
		options.signal,
		options.execFile,
	);
	if (
		!found ||
		(options.minVersion !== UNGATED_VERSION &&
			!meetsMinVersion(found, options.minVersion))
	) {
		throw new Error(agentCliUnsupported({ ...options, found }));
	}
	// Only a usable version is kept: the app can install or update the agent
	// a moment later, and Try again must see it.
	if (stamp) {
		cache.set(cacheKey(command, options.verify), {
			at: Date.now(),
			version: found,
			...stamp,
		});
	}
	return { command, env, version: found };
}
