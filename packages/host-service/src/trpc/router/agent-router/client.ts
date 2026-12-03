import {
	AGENT_ROUTER_URL,
	ORGANIZATION_HEADER,
} from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import type { ApiAuthProvider } from "../../../providers/auth/types";

const TIMEOUT_MS = 15_000;

export interface RouterCaller {
	apiAuth?: ApiAuthProvider;
	organizationId: string;
	fetch?: typeof fetch;
	routerUrl?: string;
}

export function agentRouterUrl(): string {
	return (process.env.SUPERSET_ROUTER_URL ?? AGENT_ROUTER_URL).replace(
		/\/+$/,
		"",
	);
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

/**
 * Calls the router as the person this host signs in as: the host's own bearer
 * on a machine someone owns, nothing in a box (its firewall adds the box
 * credential for the router host).
 */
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
		return (caller.fetch ?? fetch)(
			`${caller.routerUrl ?? agentRouterUrl()}${path}`,
			{
				method: init.method ?? "GET",
				headers,
				body: init.body === undefined ? undefined : JSON.stringify(init.body),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			},
		);
	};
	let response: Response;
	try {
		response = await send();
		if (response.status === 401 && caller.apiAuth) {
			caller.apiAuth.invalidateCache();
			response = await send();
		}
	} catch (cause) {
		throw new TRPCError({
			code: "SERVICE_UNAVAILABLE",
			message: "Could not reach Paradev's router.",
			cause,
		});
	}
	const text = await response.text();
	const body = text
		? (JSON.parse(text) as { error?: { message?: string } })
		: {};
	if (!response.ok)
		throw routerError(
			response.status,
			body.error?.message ?? `The router answered ${response.status}.`,
		);
	return body as T;
}
