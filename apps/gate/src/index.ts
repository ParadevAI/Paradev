import { SUPERSET_USER_ID_HEADER } from "@superset/shared/host-routing";
import {
	parseSandboxGateHost,
	SANDBOX_GATE_TICKET_PARAM,
	sandboxGateApiKey,
	sandboxHostSecret,
	verifySandboxGateTicket,
} from "@superset/shared/sandbox/gate";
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

/** Released clients read exactly 410 as a stopped box and wake it. */
function asleep(): Response {
	return new Response(null, { status: 410, headers: CORS_HEADERS });
}

/** The workspace's address now, from the API; it waits for a box being made or woken and never wakes one. */
async function currentTarget(
	env: SandboxGateEnv,
	ticket: string,
): Promise<string | 401 | 410 | null> {
	const response = await fetch(
		new URL("/api/cloud-workspaces/gate-address", env.NEXT_PUBLIC_API_URL),
		{
			method: "POST",
			headers: {
				authorization: `Bearer ${await sandboxGateApiKey(env.SANDBOX_GATE_SECRET)}`,
				"content-type": "application/json",
			},
			body: JSON.stringify({ ticket }),
		},
	).catch(() => null);
	if (response?.ok)
		return ((await response.json()) as { target: string }).target;
	if (response?.status === 403) return 401;
	if (response?.status === 410) return 410;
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
		const forward = (target: string) => {
			const upstream = new URL(`${url.pathname}${url.search}`, target);
			if (upstream.searchParams.has(SANDBOX_GATE_TICKET_PARAM)) {
				upstream.searchParams.set(SANDBOX_GATE_TICKET_PARAM, hostSecret);
			}
			return fetch(upstream, {
				method: request.method,
				headers,
				body: replayable ? undefined : request.body,
				redirect: "manual",
			});
		};
		// A body is a stream the first forward consumes; a WebSocket upgrade is a GET.
		const replayable = request.method === "GET" || request.method === "HEAD";

		let response: Response | null = null;
		if (claims.target) {
			response = await forward(claims.target);
			const stopped = response.status === 410 || response.status === 502;
			if (!replayable || !stopped) return withCors(response);
		}
		const current = await currentTarget(env, ticket);
		if (current === 401) return refused();
		if (current === 410) return asleep();
		if (!current || current === claims.target) {
			return withCors(response ?? new Response(null, { status: 502 }));
		}
		return withCors(await forward(current));
	},
} satisfies ExportedHandler<SandboxGateEnv>;
