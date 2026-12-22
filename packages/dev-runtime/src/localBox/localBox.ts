import { spawn } from "node:child_process";
import {
	createReadStream,
	mkdirSync,
	mkdtempSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
	type BoxCommands,
	type BoxDirs,
	WATCHER_TIMING_ENV,
} from "../boxClient/index.ts";

export interface LocalBox {
	commands: BoxCommands;
	dirs: BoxDirs;
	/** False makes every call fail, as a stopped box's do. */
	up: boolean;
}

/** A job's watcher waits this little in a local box: its monitor window, a report's retry and the kill delay. */
export const QUICK_WATCHER_ENV: Record<string, string> = {
	[WATCHER_TIMING_ENV.matchIntervalMs]: "20",
	[WATCHER_TIMING_ENV.reportRetryMs]: "10",
	[WATCHER_TIMING_ENV.killGraceMs]: "50",
};

/**
 * A box that is a temp folder on this machine: the same scripts run with
 * `node` here, so tests run what a real box runs. `env` is added to every
 * script's env, as a box's own env is. Its watchers wait as QUICK_WATCHER_ENV
 * says, unless `realWaits` keeps a real box's waits.
 */
export function localBox(
	opts: {
		root?: string;
		env?: Record<string, string>;
		realWaits?: boolean;
	} = {},
): LocalBox {
	const root = opts.root ?? mkdtempSync(join(tmpdir(), "dev-box-"));
	const dirs: BoxDirs = {
		agent: join(root, "agent"),
		jobs: join(root, "tmp", "sessions"),
		temp: join(root, "tmp"),
	};
	mkdirSync(dirs.agent, { recursive: true });
	mkdirSync(dirs.temp, { recursive: true });
	const box: LocalBox = {
		dirs,
		up: true,
		commands: {
			dirs,
			async run({ script, env, detached, timeoutMs }) {
				if (!box.up) throw new Error("the box is not running");
				const child = spawn("node", ["-e", script], {
					cwd: dirs.agent,
					env: {
						...process.env,
						...(opts.realWaits ? {} : QUICK_WATCHER_ENV),
						...opts.env,
						...env,
					},
					detached: detached === true,
					stdio: detached ? "ignore" : ["ignore", "pipe", "pipe"],
				});
				if (detached) {
					child.unref();
					return { exitCode: null, stdout: "", stderr: "" };
				}
				let stdout = "";
				let stderr = "";
				child.stdout?.setEncoding("utf8");
				child.stderr?.setEncoding("utf8");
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
			async readFile(path, maxBytes) {
				if (!box.up) throw new Error("the box is not running");
				try {
					const chunks: Buffer[] = [];
					for await (const chunk of createReadStream(path, { end: maxBytes }))
						chunks.push(chunk);
					return new Uint8Array(Buffer.concat(chunks));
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

export interface JobEvent {
	jobId: string;
	event: "exited" | "matched";
}

/**
 * Stands in for the API's job-event route: records what watchers post and
 * calls `onEvent` for each; it answers `status` (204 if not given). Its `url`
 * is the `apiUrl` a box client gives jobs.
 */
export async function localJobEvents(
	onEvent?: (event: JobEvent) => void | Promise<void>,
	opts: { status?: (event: JobEvent) => number } = {},
) {
	const events: JobEvent[] = [];
	const server = createServer((request, response) => {
		let body = "";
		request.on("data", (chunk) => {
			body += chunk;
		});
		request.on("end", async () => {
			const jobId = /\/jobs\/([^/]+)\/events$/.exec(request.url ?? "")?.[1];
			const event = {
				jobId: decodeURIComponent(jobId ?? ""),
				...JSON.parse(body),
			};
			events.push(event);
			await onEvent?.(event);
			response.writeHead(opts.status?.(event) ?? 204).end();
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;
	return {
		url: `http://127.0.0.1:${port}`,
		events,
		close: () => new Promise<void>((resolve) => server.close(() => resolve())),
	};
}
