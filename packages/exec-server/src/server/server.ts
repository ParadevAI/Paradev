import { homedir } from "node:os";
import {
	createDirectoryAt,
	getMetadataAt,
	readDirectoryAt,
	readFileAt,
	writeFileAt,
} from "../files";
import {
	type ExecMethod,
	type ExecParams,
	type ExecResult,
	FEATURES,
	PROTOCOL_VERSION,
} from "../protocol";
import { AgentJobRunner, type JobNotifier } from "../runner";

export interface ExecServerOptions {
	root: string;
	cwd: string;
	notifier?: JobNotifier;
	now?: () => number;
	baseEnv?: Record<string, string | undefined>;
}

export interface CallContext {
	cwd?: string;
}

export interface ExecServer {
	readonly cwd: string;
	readonly runner: AgentJobRunner;
	call<M extends ExecMethod>(
		method: M,
		params: ExecParams<M>,
		context?: CallContext,
	): Promise<ExecResult<M>>;
	hasRunning(): boolean;
	stopAll(): void;
}

type Handlers = {
	[M in ExecMethod]: (
		params: ExecParams<M>,
		context: CallContext,
	) => Promise<ExecResult<M>> | ExecResult<M>;
};

export function createExecServer(options: ExecServerOptions): ExecServer {
	const runner = new AgentJobRunner({
		rootDir: options.root,
		notifier: options.notifier,
		now: options.now,
		baseEnv: options.baseEnv,
	});

	const handlers: Handlers = {
		initialize: (_params, context) => ({
			version: PROTOCOL_VERSION,
			cwd: context.cwd ?? options.cwd,
			homeDir: homedir(),
			platform: process.platform,
			shell: "bash",
			features: FEATURES.filter(
				(feature) => feature !== "notify" || options.notifier !== undefined,
			),
		}),
		"process/start": ({ processId, ...params }, context) => {
			const meta = runner.start({
				...params,
				jobId: processId,
				cwd: context.cwd ?? options.cwd,
			});
			return { processId: meta.jobId, status: meta.status, pid: meta.pid };
		},
		"process/read": async ({ processId, ...params }) => {
			const out = await runner.output({ ...params, jobId: processId });
			return {
				status: out.status,
				chunk: out.chunk,
				nextOffset: out.nextOffset,
				exitCode: out.exitCode,
				matched: out.matched,
			};
		},
		"process/terminate": ({ sessionId, processId }) => {
			runner.get(sessionId, processId);
			runner.kill(sessionId, processId);
			return { status: runner.get(sessionId, processId).status };
		},
		"process/list": (params) => ({
			processes: runner
				.list({ sessionId: params.sessionId, status: params.status ?? "all" })
				.map((meta) => ({
					processId: meta.jobId,
					sessionId: meta.sessionId,
					status: meta.status,
					startedAt: meta.startedAt,
					endedAt: meta.endedAt,
					exitCode: meta.exitCode,
				})),
		}),
		"fs/readFile": readFileAt,
		"fs/writeFile": writeFileAt,
		"fs/getMetadata": getMetadataAt,
		"fs/readDirectory": readDirectoryAt,
		"fs/createDirectory": createDirectoryAt,
	};

	return {
		cwd: options.cwd,
		runner,
		call: async (method, params, context = {}) =>
			(handlers[method] as Handlers[typeof method])(params, context),
		hasRunning: () => runner.hasRunning(),
		stopAll: () => runner.stopAll(),
	};
}
