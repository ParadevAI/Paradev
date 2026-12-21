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
import type { HostClient } from "@superset_sh/harness/embed";
import {
	type BoxClient,
	type BoxClientOptions,
	createBoxClient,
} from "../../../boxClient/index.ts";
import {
	type JobEvent,
	localBox,
	localJobEvents,
} from "../../../localBox/index.ts";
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
	 * A box client; `prepare` runs before its first call. Calls are kept in `calls` unless `recorded` is false, as for
	 * the step's own reads of the Dev's files.
	 */
	host(options: {
		env: Record<string, string>;
		prepare?: BoxClientOptions["prepare"];
		recorded?: boolean;
	}): BoxClient;
	calls: BoxCall[];
	/** The text files in the Dev's folder now, by path under it; the skills cache is left out. */
	files(): Record<string, string>;
	close(): Promise<void>;
}

const SNAPSHOT_MAX_BYTES = 64 * 1024;

const RECORDED: (keyof HostClient)[] = [
	"exec",
	"output",
	"kill",
	"readFile",
	"writeFile",
	"mkdir",
	"stat",
	"readdir",
	"list",
];

function walk(dir: string, root: string, out: Record<string, string>) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		const key = relative(root, path);
		if (key === ".cache" || key === ".exec") continue;
		if (entry.isDirectory()) walk(path, root, out);
		else if (entry.isFile() && statSync(path).size <= SNAPSHOT_MAX_BYTES)
			out[key] = readFileSync(path, "utf8");
	}
}

/** A box that is a temp folder, run by the same scripts as a real box; jobs report to `onEvent`. */
export async function createEvalBox(
	files: Record<string, EvalFile>,
	onEvent?: (event: JobEvent) => Promise<void>,
): Promise<EvalBox> {
	const root = mkdtempSync(join(tmpdir(), "dev-eval-"));
	const local = localBox({ root, realWaits: true });
	const agentDir = local.dirs.agent;
	const home = join(root, "home");
	const tmpDir = join(root, "tmp");
	mkdirSync(home);
	for (const [path, file] of Object.entries(files)) {
		const target = join(agentDir, path);
		mkdirSync(dirname(target), { recursive: true });
		writeFileSync(target, typeof file === "string" ? file : file.text);
		if (typeof file !== "string") chmodSync(target, 0o755);
	}
	const events = await localJobEvents(onEvent);
	const calls: BoxCall[] = [];
	return {
		agentDir,
		home,
		jobsDir: local.dirs.jobs,
		tmpDir,
		calls,
		host: ({ env, prepare, recorded = true }) => {
			const client = createBoxClient({
				box: async () => local.commands,
				dirs: local.dirs,
				env,
				apiUrl: events.url,
				...(prepare ? { prepare } : {}),
			});
			if (!recorded) return client;
			const record = { ...client };
			for (const method of RECORDED) {
				const call = client[method] as (params: unknown) => Promise<unknown>;
				(record as Record<string, unknown>)[method] = (params: unknown) => {
					calls.push({
						method,
						params: params as Record<string, unknown>,
					});
					return call(params);
				};
			}
			return record;
		},
		files() {
			const out: Record<string, string> = {};
			walk(agentDir, agentDir, out);
			return out;
		},
		async close() {
			await events.close();
			rmSync(root, { recursive: true, force: true });
		},
	};
}
