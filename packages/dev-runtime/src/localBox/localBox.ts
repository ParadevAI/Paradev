import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { BoxCommands, BoxDirs } from "../boxClient/index.ts";

export interface LocalBox {
	commands: BoxCommands;
	dirs: BoxDirs;
	/** False makes every call fail, as a stopped box's do. */
	up: boolean;
}

/**
 * A box that is a temp folder on this machine: the same scripts run with
 * `node` here, so tests run what a real box runs. `env` is added to every
 * script's env, as a box's own env is.
 */
export function localBox(
	opts: { root?: string; env?: Record<string, string> } = {},
): LocalBox {
	const root = opts.root ?? mkdtempSync(join(tmpdir(), "dev-box-"));
	const dirs: BoxDirs = {
		agent: join(root, "agent"),
		jobs: join(root, "agent", ".exec", "jobs"),
		temp: join(root, "tmp"),
	};
	mkdirSync(dirs.agent, { recursive: true });
	mkdirSync(dirs.temp, { recursive: true });
	const box: LocalBox = {
		dirs,
		up: true,
		commands: {
			async run({ script, env, detached, timeoutMs }) {
				if (!box.up) throw new Error("the box is not running");
				const child = spawn("node", ["-e", script], {
					cwd: dirs.agent,
					env: { ...process.env, ...opts.env, ...env },
					detached: detached === true,
					stdio: detached ? "ignore" : ["ignore", "pipe", "pipe"],
				});
				if (detached) {
					child.unref();
					return { exitCode: null, stdout: "", stderr: "" };
				}
				let stdout = "";
				let stderr = "";
				child.stdout?.on("data", (chunk) => {
					stdout += chunk;
				});
				child.stderr?.on("data", (chunk) => {
					stderr += chunk;
				});
				const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
				const exitCode = await new Promise<number | null>((resolve) => {
					child.on("error", () => resolve(null));
					child.on("close", (code) => resolve(code));
				});
				clearTimeout(timer);
				return { exitCode, stdout, stderr };
			},
			async readFile(path) {
				if (!box.up) throw new Error("the box is not running");
				try {
					return new Uint8Array(readFileSync(path));
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
					throw error;
				}
			},
			async writeFile(path, bytes) {
				if (!box.up) throw new Error("the box is not running");
				mkdirSync(dirname(path), { recursive: true });
				writeFileSync(path, bytes);
			},
		},
	};
	return box;
}
