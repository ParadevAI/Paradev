import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import {
	createExecServer,
	execServerHandler,
	type JobNotifier,
	PROTOCOL_VERSION,
} from "@superset/exec-server";
import { type BoxHost, createBoxHost } from "../../../boxHost/index.ts";
import type { EvalFile } from "../../evalCase/index.ts";

export interface BoxCall {
	method: string;
	params: Record<string, unknown>;
}

export interface EvalBox {
	/** The Dev's folder, `/agent` in a real box. */
	agentDir: string;
	/** The box user's home. */
	home: string;
	/** Where the box keeps its processes' output. */
	jobsDir: string;
	/** Where helpers' scratch folders go, `/tmp` in a real box. */
	tmpDir: string;
	/**
	 * A box host; `prepare` runs on its first call, as on a new box connection. Calls are kept in `calls` unless
	 * `recorded` is false, as for the runner's own reads of the Dev's files.
	 */
	host(options: {
		env: Record<string, string>;
		prepare?: Parameters<typeof createBoxHost>[0]["prepare"];
		recorded?: boolean;
	}): BoxHost;
	calls: BoxCall[];
	/** The text files in the Dev's folder now, by path under it; the skills cache is left out. */
	files(): Record<string, string>;
	close(): void;
}

const SNAPSHOT_MAX_BYTES = 64 * 1024;
const PREFIX = `/${PROTOCOL_VERSION}/`;

function walk(dir: string, root: string, out: Record<string, string>) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		const key = relative(root, path);
		if (key === ".cache") continue;
		if (entry.isDirectory()) walk(path, root, out);
		else if (entry.isFile() && statSync(path).size <= SNAPSHOT_MAX_BYTES)
			out[key] = readFileSync(path, "utf8");
	}
}

/** A box served by the real exec/v1 handler on a temp folder, called in this process: no sockets. */
export function createEvalBox(
	files: Record<string, EvalFile>,
	notifier?: JobNotifier,
): EvalBox {
	const root = mkdtempSync(join(tmpdir(), "dev-eval-"));
	const agentDir = join(root, "agent");
	const home = join(root, "home");
	const tmpDir = join(root, "tmp");
	const jobsDir = join(root, "jobs");
	mkdirSync(agentDir);
	mkdirSync(home);
	mkdirSync(tmpDir);
	for (const [path, file] of Object.entries(files)) {
		const target = join(agentDir, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, typeof file === "string" ? file : file.text);
		if (typeof file !== "string") chmodSync(target, 0o755);
	}
	const server = createExecServer({
		root: jobsDir,
		cwd: agentDir,
		...(notifier ? { notifier } : {}),
	});
	const handler = execServerHandler(server, () => true);
	const calls: BoxCall[] = [];
	return {
		agentDir,
		home,
		jobsDir,
		tmpDir,
		calls,
		host: ({ env, prepare, recorded = true }) =>
			createBoxHost({
				boxKey: "eval-dev",
				ensureBox: async () => ({
					boxId: "eval-box",
					url: "http://box.eval",
					token: "eval-token",
					expiresAt: Number.MAX_SAFE_INTEGER,
				}),
				env,
				...(prepare ? { prepare } : {}),
				fetch: async (url, init) => {
					if (recorded) {
						const method = new URL(String(url)).pathname.split(PREFIX)[1] ?? "";
						const body = typeof init?.body === "string" ? init.body : "";
						calls.push({ method, params: JSON.parse(body || "{}") });
					}
					return handler(new Request(url, init));
				},
			}),
		files() {
			const out: Record<string, string> = {};
			walk(agentDir, agentDir, out);
			return out;
		},
		close() {
			server.stopAll();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
