import { SUPERSET_USER_ID_HEADER } from "@superset/shared/host-routing";
import { SANDBOX_PORTS } from "@superset/shared/sandbox/contract";
import {
	parseSandboxGateHost,
	SANDBOX_GATE_READDRESSED_HEADER,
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
	"access-control-expose-headers": SANDBOX_GATE_READDRESSED_HEADER,
};

function ticketFrom(request: Request, url: URL): string | null {
	const header = request.headers.get("authorization");
	if (header?.startsWith("Bearer ")) return header.slice(7);
	return url.searchParams.get(SANDBOX_GATE_TICKET_PARAM);
}

function refused(): Response {
	return new Response(null, { status: 401, headers: CORS_HEADERS });
}

const API_TIMEOUT_MS = 75_000;

const LATENCY_SAMPLE_RATE = 0.01;

const TRPC_PREFIX = "/trpc/";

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
	if (response?.ok) {
		const body = (await response.json().catch(() => null)) as {
			target?: unknown;
		} | null;
		return typeof body?.target === "string" ? { target: body.target } : null;
	}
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
		const receivedAt = Date.now();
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
		const replayable = request.method === "GET" || request.method === "HEAD";
		const asksApi = claims.port === SANDBOX_PORTS.hostService;
		const webSocket =
			request.headers.get("upgrade")?.toLowerCase() === "websocket";
		const sampled = Math.random() < LATENCY_SAMPLE_RATE;
		let attempts = 0;
		const forward = async (target: string) => {
			const upstream = new URL(`${url.pathname}${url.search}`, target);
			if (upstream.searchParams.has(SANDBOX_GATE_TICKET_PARAM)) {
				upstream.searchParams.set(SANDBOX_GATE_TICKET_PARAM, hostSecret);
			}
			const sentAt = Date.now();
			const response = await fetch(upstream, {
				method: request.method,
				headers,
				body: replayable ? undefined : request.body,
				redirect: "manual",
			});
			attempts += 1;
			if (sampled || (webSocket && response.status === 101)) {
				const answeredAt = Date.now();
				console.log({
					message: "[gate] box response",
					ms: answeredAt - receivedAt,
					boxMs: answeredAt - sentAt,
					status: response.status,
					method: request.method,
					webSocket,
					colo: request.cf?.colo ?? null,
					country: request.cf?.country ?? null,
					workspaceId: claims.workspaceId,
					userId: claims.userId,
					port: claims.port,
					...(asksApi &&
						!webSocket &&
						url.pathname.startsWith(TRPC_PREFIX) && {
							procedure: url.pathname.slice(TRPC_PREFIX.length),
						}),
					attempt: attempts,
				});
			}
			return response;
		};

		if (!claims.target) {
			const current = asksApi ? await askApi(env, ticket) : null;
			if (!current) return answer(502);
			if (current instanceof Response) return current;
			return withCors(await forward(current.target));
		}
		const response = await forward(claims.target);
		if (
			!asksApi ||
			!replayable ||
			(response.status !== 410 && response.status !== 502)
		) {
			return withCors(response);
		}
		const current = await askApi(env, ticket);
		if (current instanceof Response) {
			if (current.status !== SANDBOX_STOPPED_STATUS) return withCors(response);
			await response.body?.cancel();
			return current;
		}
		if (!current || current.target === claims.target) {
			return withCors(response);
		}
		await response.body?.cancel();
		const replayed = withCors(await forward(current.target));
		if (!replayed.webSocket) {
			replayed.headers.set(SANDBOX_GATE_READDRESSED_HEADER, "1");
		}
		return replayed;
	},
} satisfies ExportedHandler<SandboxGateEnv>;
