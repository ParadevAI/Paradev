import { SUPERSET_USER_ID_HEADER } from "@superset/shared/host-routing";
import {
	parseSandboxGateHost,
	SANDBOX_GATE_TICKET_PARAM,
	sandboxGateApiKey,
	sandboxHostSecret,
	verifySandboxGateTicket,
} from "@superset/shared/sandbox/gate";
import {
	SANDBOX_PROVISIONING_STATUS,
	SANDBOX_STOPPED_STATUS,
} from "@superset/shared/sandbox/reach";
import { assertEnv, type SandboxGateEnv } from "./env";

/**
 * The desktop renderer is a browser, so every call is cross-origin. A ticket
 * is what admits a request; the origin it came from adds nothing, and a
 * preflight carries no ticket, so it is answered here without one.
 */
const CORS_HEADERS: Record<string, string> = {
	"access-control-allow-origin": "*",
	"access-control-allow-methods": "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
	"access-control-allow-headers": [
		"authorization",
		"content-type",
		"trpc-accept",
		"x-superset-client-machine-id",
		SUPERSET_USER_ID_HEADER,
	].join(", "),
	"access-control-max-age": "86400",
};

function ticketFrom(request: Request, url: URL): string | null {
	const header = request.headers.get("authorization");
	if (header?.startsWith("Bearer ")) return header.slice(7);
	return url.searchParams.get(SANDBOX_GATE_TICKET_PARAM);
}

function refused(): Response {
	return new Response(null, { status: 401, headers: CORS_HEADERS });
}

const FORWARD_TIMEOUT_MS = 30_000;
const API_TIMEOUT_MS = 75_000;

function answer(status: number): Response {
	return new Response(null, { status, headers: CORS_HEADERS });
}

/** A new address, or what to answer instead; null when the API has no say (an unknown row, an error). */
async function askApi(
	env: SandboxGateEnv,
	ticket: string,
): Promise<{ target: string } | Response | null> {
	const response = await fetch(
		new URL("/api/cloud-workspaces/gate-address", env.NEXT_PUBLIC_API_URL),
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${await sandboxGateApiKey(env.SANDBOX_GATE_SECRET)}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({ ticket }),
			signal: AbortSignal.timeout(API_TIMEOUT_MS),
		},
	).catch(() => null);
	if (response?.ok) return (await response.json()) as { target: string };
	if (response?.status === 403) return refused();
	if (
		response?.status === SANDBOX_STOPPED_STATUS ||
		response?.status === SANDBOX_PROVISIONING_STATUS
	) {
		return answer(response.status);
	}
	return null;
}

function withCors(response: Response): Response {
	if (response.webSocket) return response;
	const out = new Response(response.body, response);
	for (const [name, value] of Object.entries(CORS_HEADERS)) {
		if (!out.headers.has(name)) out.headers.set(name, value);
	}
	return out;
}

export default {
	async fetch(request, env) {
		assertEnv(env);
		if (request.method === "OPTIONS") {
			return new Response(null, { status: 204, headers: CORS_HEADERS });
		}
		const url = new URL(request.url);
		const ticket = ticketFrom(request, url);
		const claims = ticket
			? await verifySandboxGateTicket(env.SANDBOX_GATE_SECRET, ticket)
			: null;
		if (!ticket || !claims) return refused();
		// Every workspace is its own origin, so a ticket must not open one
		// workspace's hostname onto another's sandbox.
		if (env.SANDBOX_GATE_DOMAIN) {
			const bound = parseSandboxGateHost(url.hostname, env.SANDBOX_GATE_DOMAIN);
			if (
				!bound ||
				bound.workspaceId !== claims.workspaceId ||
				bound.port !== claims.port
			) {
				return refused();
			}
		}

		const hostSecret = await sandboxHostSecret(
			env.SANDBOX_GATE_SECRET,
			claims.workspaceId,
		);
		const headers = new Headers(request.headers);
		headers.set("authorization", `Bearer ${hostSecret}`);
		headers.set(SUPERSET_USER_ID_HEADER, claims.userId);
		// A body is a stream the first forward consumes; a WebSocket upgrade is a GET.
		const replayable = request.method === "GET" || request.method === "HEAD";
		const forward = async (target: string, timeoutMs?: number) => {
			const upstream = new URL(`${url.pathname}${url.search}`, target);
			if (upstream.searchParams.has(SANDBOX_GATE_TICKET_PARAM)) {
				upstream.searchParams.set(SANDBOX_GATE_TICKET_PARAM, hostSecret);
			}
			const controller = new AbortController();
			const timer = timeoutMs
				? setTimeout(() => controller.abort(), timeoutMs)
				: undefined;
			try {
				return await fetch(upstream, {
					method: request.method,
					headers,
					body: replayable ? undefined : request.body,
					redirect: "manual",
					signal: controller.signal,
				});
			} catch (error) {
				if (controller.signal.aborted) return answer(504);
				throw error;
			} finally {
				clearTimeout(timer);
			}
		};

		if (!claims.target) {
			const current = await askApi(env, ticket);
			if (!current) return answer(502);
			if (current instanceof Response) return current;
			return withCors(await forward(current.target));
		}
		const response = await forward(
			claims.target,
			replayable ? FORWARD_TIMEOUT_MS : undefined,
		);
		if (!replayable || ![410, 502, 504].includes(response.status)) {
			return withCors(response);
		}
		const current = await askApi(env, ticket);
		if (current instanceof Response) {
			return current.status === SANDBOX_STOPPED_STATUS
				? current
				: withCors(response);
		}
		if (!current || current.target === claims.target) {
			return withCors(response);
		}
		return withCors(await forward(current.target));
	},
} satisfies ExportedHandler<SandboxGateEnv>;
