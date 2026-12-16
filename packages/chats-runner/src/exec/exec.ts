import type { IncomingMessage, ServerResponse } from "node:http";
import {
	createExecServer,
	type ExecServer,
	execServerHandler,
	type JobNotifier,
} from "@superset/exec-server";
import type { ExecGrant } from "../auth/auth.ts";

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

function bearer(request: Request): string | null {
	const match = /^Bearer\s+(\S+)$/i.exec(
		request.headers.get("authorization") ?? "",
	);
	return match?.[1] ?? null;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks);
}

function toRequest(req: IncomingMessage, body: Buffer): Request {
	const headers = new Headers();
	for (const [name, value] of Object.entries(req.headers)) {
		if (typeof value === "string") headers.set(name, value);
		else if (value) for (const v of value) headers.append(name, v);
	}
	const hasBody = req.method !== "GET" && req.method !== "HEAD";
	return new Request(new URL(req.url ?? "/", "http://box").href, {
		method: req.method,
		headers,
		body: hasBody ? new Uint8Array(body) : undefined,
	});
}

/** `POST /exec/v1/<method>`: runs processes and uses files in the box, for callers holding an `exec` token for it. */
export function createBoxExec(opts: BoxExecOptions): BoxExec {
	const server = createExecServer({
		root: opts.jobsDir,
		cwd: opts.cwd,
		notifier: opts.notifier,
	});
	const fetchHandler = execServerHandler(server, async (request) => {
		const token = bearer(request);
		if (!token) return false;
		return opts.verify(token).then(
			() => true,
			() => false,
		);
	});
	return {
		server,
		handle: async (req, res) => {
			const response = await fetchHandler(toRequest(req, await readBody(req)));
			res.writeHead(response.status, Object.fromEntries(response.headers));
			res.end(Buffer.from(await response.arrayBuffer()));
		},
	};
}
