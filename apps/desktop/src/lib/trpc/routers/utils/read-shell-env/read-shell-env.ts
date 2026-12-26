import { spawn } from "node:child_process";
import { stripVTControlCharacters } from "node:util";
import defaultShell from "default-shell";

const DELIMITER = "_SHELL_ENV_DELIMITER_";

// Same probe as sindresorhus/shell-env: `command` skips aliases or
// functions named `env`.
const PROBE_ARGS = [
	"-ilc",
	`echo -n "${DELIMITER}"; command env; echo -n "${DELIMITER}"; exit`,
];

const PROBE_ENV = {
	// Oh My Zsh's auto-update prompt can block the shell.
	DISABLE_AUTO_UPDATE: "true",
	// Keeps the Oh My Zsh tmux plugin from starting tmux.
	ZSH_TMUX_AUTOSTARTED: "true",
	ZSH_TMUX_AUTOSTART: "false",
};

const FALLBACK_SHELLS = ["/bin/zsh", "/bin/bash"];

export function parseShellEnvOutput(stdout: string): Record<string, string> {
	const section = stdout.split(DELIMITER)[1];
	if (section === undefined) {
		throw new Error("[shell-env] delimiter not found in shell output");
	}
	const result: Record<string, string> = {};
	for (const line of stripVTControlCharacters(section).split("\n")) {
		if (!line) continue;
		const [key, ...values] = line.split("=");
		if (key) result[key] = values.join("=");
	}
	return result;
}

/**
 * A login env is a few KiB. Past this, the rc files are printing without end,
 * so the probe is killed rather than buffered.
 */
export const MAX_PROBE_OUTPUT_BYTES = 1024 * 1024;

export interface ShellProbeOptions {
	/** Kills the probe and rejects, as on the caller's timeout. */
	signal?: AbortSignal;
	maxOutputBytes?: number;
}

/** The probe leads its own process group, so this reaches what its rc files started too. */
function killProbeGroup(pid: number | undefined) {
	if (!pid) return;
	try {
		process.kill(-pid, "SIGKILL");
	} catch {
		// Already gone.
	}
}

/**
 * Runs `shell -ilc` and returns the output, with the shell in a new session
 * (`detached: true` calls setsid) so it has no controlling terminal.
 *
 * An interactive bash or zsh that shares our controlling terminal makes its
 * own process group the terminal's foreground group. When Paradev was started
 * from a terminal, that leaves the app's process group in the background: the
 * next tty read or termios change from any of its processes stops the whole
 * group with SIGTTIN/SIGTTOU, and the launching shell reports
 * `[1]+ Stopped superset`. Ctrl+C and Ctrl+Z also reach the probe shell
 * instead of the app while it runs.
 *
 * Being detached, the probe no longer dies with the app's terminal or process
 * group, so it is killed here instead: when the app exits, when `signal`
 * aborts, and when its output passes `maxOutputBytes`.
 */
export function runShellProbe(
	shell: string,
	env: NodeJS.ProcessEnv = process.env,
	{ signal, maxOutputBytes = MAX_PROBE_OUTPUT_BYTES }: ShellProbeOptions = {},
): Promise<string> {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason);
			return;
		}
		let child: ReturnType<typeof spawn>;
		try {
			child = spawn(shell, PROBE_ARGS, {
				detached: true,
				stdio: ["ignore", "pipe", "ignore"],
				env: { ...env, ...PROBE_ENV },
			});
		} catch (error) {
			reject(error);
			return;
		}

		const kill = () => killProbeGroup(child.pid);
		let settled = false;
		const settle = (outcome: () => void) => {
			if (settled) return;
			settled = true;
			process.off("exit", kill);
			signal?.removeEventListener("abort", onAbort);
			outcome();
		};
		const fail = (error: unknown) => {
			kill();
			// A daemon from the rc files can hold the pipe open after the kill.
			child.stdout?.destroy();
			settle(() => reject(error));
		};
		const onAbort = () => fail(signal?.reason);

		process.on("exit", kill);
		signal?.addEventListener("abort", onAbort, { once: true });

		const chunks: Buffer[] = [];
		let bytes = 0;
		child.stdout?.on("data", (chunk: Buffer) => {
			bytes += chunk.length;
			if (bytes > maxOutputBytes) {
				fail(
					new Error(
						`[shell-env] ${shell} printed more than ${maxOutputBytes} bytes`,
					),
				);
				return;
			}
			chunks.push(chunk);
		});
		child.once("error", (error) => settle(() => reject(error)));
		child.once("close", (code, exitSignal) => {
			settle(() => {
				if (code === 0) {
					resolve(Buffer.concat(chunks).toString("utf8"));
				} else {
					reject(
						new Error(
							`[shell-env] ${shell} exited with ${exitSignal ?? `code ${code}`}`,
						),
					);
				}
			});
		});
	});
}

/**
 * The environment of the user's interactive login shell. A drop-in for
 * `shellEnv()` from sindresorhus/shell-env, which cannot detach the shell
 * from the terminal (see runShellProbe). Falls back to /bin/zsh and
 * /bin/bash, then to process.env, when the default shell fails. An aborted
 * `signal` stops the probe in flight and skips the fallbacks.
 */
export async function readShellEnv(
	env: NodeJS.ProcessEnv = process.env,
	options: Pick<ShellProbeOptions, "signal"> = {},
): Promise<Record<string, string | undefined>> {
	if (process.platform === "win32") return env;
	for (const candidate of [
		defaultShell,
		...FALLBACK_SHELLS.filter((shell) => shell !== defaultShell),
	]) {
		options.signal?.throwIfAborted();
		try {
			return parseShellEnvOutput(await runShellProbe(candidate, env, options));
		} catch (error) {
			if (options.signal?.aborted) throw error;
		}
	}
	return env;
}
