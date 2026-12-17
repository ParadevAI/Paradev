import { ExecClientError } from "@superset/exec-server/client";
import { HostCallError, type HostClient } from "@superset_sh/harness/embed";
import type { BoxHost } from "../../../boxHost/index.ts";

async function mapped<T>(call: Promise<T>): Promise<T> {
	try {
		return await call;
	} catch (error) {
		if (!(error instanceof ExecClientError)) throw error;
		throw new HostCallError(error.message, error.status, error.code);
	}
}

/**
 * pdev's host on the Dev's box. Every call goes through the box host, so the first one starts the box. The box's
 * features are asked once, on the first command.
 */
export function boxHostClient(box: BoxHost, sessionId: string): HostClient {
	let features: Promise<ReadonlySet<"env" | "notify" | "list">> | undefined;
	const askFeatures = () => {
		features ??= mapped(box.initialize({ sessionId })).then(
			(info) => new Set(info.features),
		);
		features.catch(() => {
			features = undefined;
		});
		return features;
	};
	return {
		async exec({ env, notify, maxRuntimeMs, description, ...input }) {
			const has = await askFeatures();
			const started = await mapped(
				box.processStart({
					...input,
					...(description ? { description } : {}),
					...(env && has.has("env") ? { env } : {}),
					...(notify && has.has("notify") ? { notify } : {}),
					...(maxRuntimeMs ? { maxRuntimeMs } : {}),
				}),
			);
			return {
				jobId: started.processId,
				status: started.status,
				pid: started.pid,
				logPath: "",
			};
		},
		async output({ jobId, ...input }) {
			const read = await mapped(
				box.processRead({ ...input, processId: jobId }),
			);
			return { ...read, jobId, logPath: "" };
		},
		kill: ({ sessionId, jobId }) =>
			mapped(box.processTerminate({ sessionId, processId: jobId })),
		readFile: (input) => mapped(box.fsReadFile(input)),
		writeFile: (input) => mapped(box.fsWriteFile(input)),
		mkdir: (input) => mapped(box.fsCreateDirectory(input)),
		stat: (input) => mapped(box.fsGetMetadata(input)),
		readdir: (input) => mapped(box.fsReadDirectory(input)),
		features: askFeatures,
		async list(input) {
			const { processes } = await mapped(box.processList(input));
			return processes.map(({ processId, ...job }) => ({
				jobId: processId,
				...job,
			}));
		},
	};
}
