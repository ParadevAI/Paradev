import { execFile, spawn } from "node:child_process";

export const ENV_COMMAND_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const TASKKILL_TIMEOUT_MS = 5_000;
const ENV_LINE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;

export type EnvCommandResult =
	| { ok: true; env: Record<string, string> }
	| { ok: false; reason: string };

function unquote(value: string): string {
	const first = value[0];
	if (
		value.length >= 2 &&
		(first === '"' || first === "'") &&
		value.endsWith(first)
	) {
		return value.slice(1, -1);
	}
	return value;
}

export function parseEnvOutput(stdout: string): Record<string, string> {
	const env: Record<string, string> = {};
	for (const line of stdout.split(/\r?\n/)) {
		const match = ENV_LINE.exec(line.trimStart());
		if (match?.[1] && match[2] !== undefined && !match[2].includes("\0")) {
			env[match[1]] = unquote(match[2]);
		}
	}
	return env;
}

function killTree(pid: number | undefined): void {
	if (pid === undefined) return;
	if (process.platform === "win32") {
		execFile(
			"taskkill",
			["/pid", String(pid), "/T", "/F"],
			{ timeout: TASKKILL_TIMEOUT_MS, windowsHide: true },
			() => {},
		);
		return;
	}
	try {
		process.kill(-pid, "SIGKILL");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ESRCH") {
			console.warn("[chat-v3] could not stop an environment command", error);
		}
	}
}

/**
 * Runs an agent config's environment command in `/bin/sh` (`cmd.exe` on
 * Windows), not the user's shell: its rc files would run first, and the env
 * already holds the login PATH. A failure reason never carries the output,
 * because the output is the user's secrets.
 */
export function runEnvCommand(options: {
	command: string;
	cwd: string;
	env: Record<string, string>;
	timeoutMs?: number;
}): Promise<EnvCommandResult> {
	const timeoutMs = options.timeoutMs ?? ENV_COMMAND_TIMEOUT_MS;
	return new Promise((resolve) => {
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (result: EnvCommandResult) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(result);
		};
		let child: ReturnType<typeof spawn>;
		try {
			child = spawn(options.command, {
				cwd: options.cwd,
				env: options.env,
				shell: true,
				detached: process.platform !== "win32",
				stdio: ["ignore", "pipe", "ignore"],
				windowsHide: true,
			});
		} catch (error) {
			finish({
				ok: false,
				reason: (error as NodeJS.ErrnoException).code ?? "could not start",
			});
			return;
		}
		child.on("error", (error: NodeJS.ErrnoException) =>
			finish({ ok: false, reason: error.code ?? "could not start" }),
		);
		timer = setTimeout(() => {
			killTree(child.pid);
			finish({ ok: false, reason: `timed out after ${timeoutMs} ms` });
		}, timeoutMs);
		const chunks: Buffer[] = [];
		let bytes = 0;
		child.stdout?.on("data", (chunk: Buffer) => {
			if (settled) return;
			bytes += chunk.length;
			if (bytes > MAX_OUTPUT_BYTES) {
				killTree(child.pid);
				finish({ ok: false, reason: "printed more than 1 MB" });
				return;
			}
			chunks.push(chunk);
		});
		child.on("close", (code, signal) => {
			if (code === 0) {
				finish({
					ok: true,
					env: parseEnvOutput(Buffer.concat(chunks).toString("utf8")),
				});
				return;
			}
			killTree(child.pid);
			finish({
				ok: false,
				reason: signal ? `stopped by ${signal}` : `exited with code ${code}`,
			});
		});
	});
}
