import { z } from "zod";
import { ExecError } from "../errors";
import {
	type ErrorCode,
	isExecMethod,
	methods,
	PROTOCOL_VERSION,
} from "../protocol";
import type { ExecServer } from "../server";

export type ExecAuth = (request: Request) => Promise<boolean> | boolean;

const HTTP_STATUS: Record<ErrorCode, number> = {
	BAD_REQUEST: 400,
	UNAUTHORIZED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	METHOD_NOT_FOUND: 404,
	PAYLOAD_TOO_LARGE: 413,
	PRECONDITION_FAILED: 412,
	INTERNAL: 500,
};

const PREFIX = `/${PROTOCOL_VERSION}/`;

function errorJson(code: ErrorCode, message: string, status?: number) {
	return Response.json(
		{ error: { code, message } },
		{ status: status ?? HTTP_STATUS[code] },
	);
}

async function readBody(request: Request): Promise<unknown> {
	const text = await request.text();
	if (text.trim() === "") return {};
	try {
		return JSON.parse(text);
	} catch {
		throw new ExecError("BAD_REQUEST", "The body is not valid JSON.");
	}
}

export function execServerHandler(
	server: ExecServer,
	auth: ExecAuth,
): (request: Request) => Promise<Response> {
	return async (request) => {
		if (!(await auth(request))) {
			return errorJson("UNAUTHORIZED", "Unauthorized");
		}
		const pathname = new URL(request.url).pathname;
		const at = pathname.indexOf(PREFIX);
		const method = at === -1 ? "" : pathname.slice(at + PREFIX.length);
		if (!isExecMethod(method)) {
			return errorJson("METHOD_NOT_FOUND", `Unknown method: ${method}`);
		}
		if (request.method !== "POST") {
			return errorJson("BAD_REQUEST", "Use POST.", 405);
		}
		try {
			const parsed = methods[method].params.safeParse(await readBody(request));
			if (!parsed.success) {
				return errorJson("BAD_REQUEST", z.prettifyError(parsed.error));
			}
			const result = await server.call(method, parsed.data as never);
			return Response.json(methods[method].result.parse(result));
		} catch (error) {
			if (error instanceof ExecError) {
				return errorJson(error.code, error.message);
			}
			return errorJson(
				"INTERNAL",
				error instanceof Error ? error.message : String(error),
			);
		}
	};
}
