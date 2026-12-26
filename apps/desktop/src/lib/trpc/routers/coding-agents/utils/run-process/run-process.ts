import { spawn } from "node:child_process";

export interface RunResult {
	code: number | null;
	stdout: string;
}

/**
 * Runs with no stdin, so a CLI never waits on a prompt nobody can answer.
 * The child and everything it started are killed when `signal` aborts, e.g.
 * when an install is cancelled.
 */
export function runProcess(
	command: string,
	args: string[],
	options: {
		env: Record<string, string>;
		timeoutMs: number;
		signal?: AbortSignal;
	},
): Promise<RunResult> {
	return new Promise((resolve, reject) => {
		const ownGroup = process.platform !== "win32";
		const child = spawn(command, args, {
			env: options.env,
			stdio: ["ignore", "pipe", "pipe"],
			detached: ownGroup,
		});
		let stdout = "";
		child.stdout?.on("data", (data: Buffer) => {
			stdout += data.toString("utf8");
		});
		child.stderr?.resume();
		const kill = () => {
			if (ownGroup && child.pid !== undefined) {
				try {
					process.kill(-child.pid, "SIGKILL");
					return;
				} catch {}
			}
			child.kill("SIGKILL");
		};
		const timer = setTimeout(kill, options.timeoutMs);
		options.signal?.addEventListener("abort", kill, { once: true });
		const settle = () => {
			clearTimeout(timer);
			options.signal?.removeEventListener("abort", kill);
		};
		child.on("error", (error) => {
			settle();
			reject(error);
		});
		child.on("close", (code) => {
			settle();
			resolve({ code, stdout });
		});
	});
}
