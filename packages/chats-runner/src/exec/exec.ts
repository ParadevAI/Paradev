import type { IncomingMessage, ServerResponse } from "node:http";
import {
	createExecServer,
	type ExecServer,
	execServerHandler,
	type JobNotifier,
} from "@superset/exec-server";
import { MAX_REQUEST_BYTES } from "@superset/exec-server/protocol";
import type { ExecGrant } from "../auth/auth.ts";
import {
	BodyTooLargeError,
	bearerFromHeader,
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
	maxBodyBytes?: number;
}

export interface BoxExec {
	server: ExecServer;
	handle: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
}

function refuse(res: ServerResponse, status: 401 | 413, message: string) {
	const code = status === 401 ? "UNAUTHORIZED" : "PAYLOAD_TOO_LARGE";
	return sendWebResponse(
		res,
		Response.json(
			{ error: { code, message } },
			{ status, headers: { connection: "close" } },
		),
	);
}

/** `POST /exec/v1/<method>`: runs processes and uses files in the box, for callers holding an `exec` token for it. */
export function createBoxExec(opts: BoxExecOptions): BoxExec {
	const maxBodyBytes = opts.maxBodyBytes ?? MAX_REQUEST_BYTES;
	const server = createExecServer({
		root: opts.jobsDir,
		cwd: opts.cwd,
		notifier: opts.notifier,
	});
	const fetchHandler = execServerHandler(server, () => true);
	return {
		server,
		handle: async (req, res) => {
			const token = bearerFromHeader(req.headers.authorization);
			const allowed =
				token !== null &&
				(await opts.verify(token).then(
					() => true,
					() => false,
				));
			if (!allowed) return refuse(res, 401, "Unauthorized");
			if (Number(req.headers["content-length"] ?? 0) > maxBodyBytes) {
				return refuse(res, 413, "The request body is too large.");
			}
			let request: Request;
			try {
				request = await toWebRequest(req, { maxBytes: maxBodyBytes });
			} catch (error) {
				if (!(error instanceof BodyTooLargeError)) throw error;
				return refuse(res, 413, error.message);
			}
			await sendWebResponse(res, await fetchHandler(request));
		},
	};
}
