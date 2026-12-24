import {
	AGENT_ROUTER_URL,
	ORGANIZATION_HEADER,
} from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import type { ApiAuthProvider } from "../../../providers/auth/types";
import { rethrowSessionRejected } from "../host/cloud-api-error";

const TIMEOUT_MS = 15_000;

export interface RouterCaller {
	apiAuth?: ApiAuthProvider;
	organizationId: string;
	userId?: string;
	fetch?: typeof fetch;
}

function routerError(status: number, message: string): TRPCError {
	const code =
		status === 401
			? "UNAUTHORIZED"
			: status === 403
				? "FORBIDDEN"
				: status === 404
					? "NOT_FOUND"
					: status >= 400 && status < 500
						? "BAD_REQUEST"
						: "BAD_GATEWAY";
	return new TRPCError({ code, message });
}

function readBody(text: string): { error?: { message?: string } } | undefined {
	if (!text) return {};
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

// A box sends no bearer; its firewall adds the box credential.
export async function callRouter<T>(
	caller: RouterCaller,
	path: string,
	init: { method?: string; body?: unknown } = {},
): Promise<T> {
	const send = async () => {
		const headers: Record<string, string> = {
			...(await caller.apiAuth?.getHeaders()),
			[ORGANIZATION_HEADER]: caller.organizationId,
		};
		if (init.body !== undefined) headers["content-type"] = "application/json";
		return (caller.fetch ?? fetch)(`${AGENT_ROUTER_URL}${path}`, {
			method: init.method ?? "GET",
			headers,
			body: init.body === undefined ? undefined : JSON.stringify(init.body),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	};
	let response: Response;
	try {
		response = await send();
		if (response.status === 401 && caller.apiAuth) {
			caller.apiAuth.invalidateCache();
			response = await send();
		}
	} catch (cause) {
		rethrowSessionRejected(cause);
		throw new TRPCError({
			code: "SERVICE_UNAVAILABLE",
			message: "Could not reach Paradev's router.",
			cause,
		});
	}
	const body = readBody(await response.text());
	if (!response.ok || !body)
		throw routerError(
			response.status,
			body?.error?.message ?? `The router answered ${response.status}.`,
		);
	return body as T;
}
