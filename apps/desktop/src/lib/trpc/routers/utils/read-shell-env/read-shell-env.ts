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
 */
export function runShellProbe(
	shell: string,
	env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
	return new Promise((resolve, reject) => {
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
		const chunks: Buffer[] = [];
		child.stdout?.on("data", (chunk: Buffer) => chunks.push(chunk));
		child.once("error", reject);
		child.once("close", (code, signal) => {
			if (code === 0) {
				resolve(Buffer.concat(chunks).toString("utf8"));
			} else {
				reject(
					new Error(
						`[shell-env] ${shell} exited with ${signal ?? `code ${code}`}`,
					),
				);
			}
		});
	});
}

/**
 * The environment of the user's interactive login shell. A drop-in for
 * `shellEnv()` from sindresorhus/shell-env, which cannot detach the shell
 * from the terminal (see runShellProbe). Falls back to /bin/zsh and
 * /bin/bash, then to process.env, when the default shell fails.
 */
export async function readShellEnv(
	env: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, string | undefined>> {
	if (process.platform === "win32") return env;
	for (const candidate of [
		defaultShell,
		...FALLBACK_SHELLS.filter((shell) => shell !== defaultShell),
	]) {
		try {
			return parseShellEnvOutput(await runShellProbe(candidate, env));
		} catch {}
	}
	return env;
}
