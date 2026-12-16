import type { IncomingMessage, ServerResponse } from "node:http";
import {
	createExecServer,
	type ExecServer,
	execServerHandler,
	type JobNotifier,
} from "@superset/exec-server";
import type { ExecGrant } from "../auth/auth.ts";
import {
	bearerToken,
	sendWebResponse,
	toWebRequest,
} from "../web-request/web-request.ts";

export const EXEC_PATH_PREFIX = "/exec/v1/";

export interface BoxExecOptions {
	/** Where commands run when a call names no folder. */
	cwd: string;
	/** Job records and logs. On the Dev's storage, so output stays readable after a wake. */
	jobsDir: string;
	verify: (token: string) => Promise<ExecGrant>;
	notifier?: JobNotifier;
}

export interface BoxExec {
	server: ExecServer;
	handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
}

/** `POST /exec/v1/<method>`: runs processes and uses files in the box, for callers holding an `exec` token for it. */
export function createBoxExec(opts: BoxExecOptions): BoxExec {
	const server = createExecServer({
		root: opts.jobsDir,
		cwd: opts.cwd,
		notifier: opts.notifier,
	});
	const fetchHandler = execServerHandler(server, async (request) => {
		const token = bearerToken(request);
		if (!token) return false;
		return opts.verify(token).then(
			() => true,
			() => false,
		);
	});
	return {
		server,
		handle: async (req, res) =>
			sendWebResponse(res, await fetchHandler(await toWebRequest(req))),
	};
}
