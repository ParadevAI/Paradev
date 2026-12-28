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
import { workerAccessAllowed } from "@superset/shared/verify-jwt";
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

// Chromium keeps a 410 without cache-control as fresh forever, so an asleep box's answer would outlive the box.
const ERROR_HEADERS: Record<string, string> = {
	...CORS_HEADERS,
	"cache-control": "no-store",
};

function ticketFrom(request: Request, url: URL): string | null {
	const header = request.headers.get("authorization");
	if (header?.startsWith("Bearer ")) return header.slice(7);
	return url.searchParams.get(SANDBOX_GATE_TICKET_PARAM);
}

type RefusalReason = "bad_ticket" | "wrong_host";

interface LogContext {
	workspaceId: string;
	userId: string;
	port: number;
}

function refused(
	reason: RefusalReason,
	context?: Partial<LogContext>,
): Response {
	console.warn({ event: "gate.refused", reason, ...context });
	return new Response(null, { status: 401, headers: ERROR_HEADERS });
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function logLevel(status: number): "error" | "warn" | "log" {
	if (status >= 500) return "error";
	if (status === 401 || status === 403) return "warn";
	return "log";
}

const API_TIMEOUT_MS = 75_000;

const LOG_SAMPLE_RATE = 0.01;

const TRPC_PREFIX = "/trpc/";

function answer(status: number): Response {
	return new Response(null, { status, headers: ERROR_HEADERS });
}

/** A new address, or what to answer instead; null when the API has no say (an unknown row, an error). */
async function askApi(
	env: SandboxGateEnv,
	ticket: string,
	context: LogContext,
): Promise<{ target: string } | Response | null> {
	let response: Response;
	try {
		response = await fetch(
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
		);
	} catch (error) {
		console.error({
			event: "gate.api_failed",
			...context,
			error: errorText(error),
		});
		return null;
	}
	if (response.ok) {
		const body = (await response.json().catch(() => null)) as {
			target?: unknown;
		} | null;
		if (typeof body?.target === "string") return { target: body.target };
		console.error({
			event: "gate.api_failed",
			...context,
			status: response.status,
			error: "no target in response",
		});
		return null;
	}
	if (response.status === 403) {
		console.warn({ event: "gate.api_refused", ...context });
		return answer(401);
	}
	if (
		response.status === SANDBOX_STOPPED_STATUS ||
		response.status === SANDBOX_PROVISIONING_STATUS
	) {
		return answer(response.status);
	}
	if (response.status === 404) {
		console.warn({ event: "gate.unknown_workspace", ...context });
		return null;
	}
	console.error({
		event: "gate.api_failed",
		...context,
		status: response.status,
	});
	return null;
}

function forBrowser(response: Response): Response {
	if (response.webSocket) return response;
	const out = new Response(response.body, response);
	const headers = response.status >= 400 ? ERROR_HEADERS : CORS_HEADERS;
	for (const [name, value] of Object.entries(headers)) {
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
		if (!ticket) return answer(401);
		if (!claims) {
			if (Math.random() < LOG_SAMPLE_RATE) return refused("bad_ticket");
			return answer(401);
		}
		const context: LogContext = {
			workspaceId: claims.workspaceId,
			userId: claims.userId,
			port: claims.port,
		};
		// Every workspace is its own origin, so a ticket must not open one
		// workspace's hostname onto another's sandbox.
		if (env.SANDBOX_GATE_DOMAIN) {
			const bound = parseSandboxGateHost(url.hostname, env.SANDBOX_GATE_DOMAIN);
			if (
				!bound ||
				bound.workspaceId !== claims.workspaceId ||
				bound.port !== claims.port
			) {
				return refused("wrong_host", context);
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
		const sampled = Math.random() < LOG_SAMPLE_RATE;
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
			return { response, sentAt, attempt: attempts };
		};
		type Sent = Awaited<ReturnType<typeof forward>>;
		const report = (
			{ response, sentAt, attempt }: Sent,
			level: "error" | "warn" | "log",
		) => {
			const answeredAt = Date.now();
			console[level]({
				event: "gate.box_response",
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
				attempt,
			});
		};
		const answerWith = (sent: Sent) => {
			const level = logLevel(sent.response.status);
			if (
				sampled ||
				level !== "log" ||
				sent.attempt > 1 ||
				(webSocket && sent.response.status === 101)
			) {
				report(sent, level);
			}
			return forBrowser(sent.response);
		};

		if (!claims.target) {
			const current = asksApi ? await askApi(env, ticket, context) : null;
			if (!current) {
				if (!asksApi) console.error({ event: "gate.no_target", ...context });
				return answer(502);
			}
			if (current instanceof Response) return current;
			return answerWith(await forward(current.target));
		}
		try {
			if (
				!(await workerAccessAllowed(env.NEXT_PUBLIC_API_URL, "Sandbox", ticket))
			)
				return answer(401);
		} catch {
			return answer(503);
		}
		const first = await forward(claims.target);
		const { response } = first;
		if (
			!asksApi ||
			!replayable ||
			(response.status !== 410 && response.status !== 502)
		) {
			return answerWith(first);
		}
		const current = await askApi(env, ticket, context);
		if (current instanceof Response) {
			if (current.status !== SANDBOX_STOPPED_STATUS) return answerWith(first);
			report(first, "log");
			await response.body?.cancel();
			return current;
		}
		if (!current || current.target === claims.target) {
			return answerWith(first);
		}
		report(first, "log");
		await response.body?.cancel();
		const replayed = answerWith(await forward(current.target));
		if (!replayed.webSocket) {
			replayed.headers.set(SANDBOX_GATE_READDRESSED_HEADER, "1");
		}
		return replayed;
	},
} satisfies ExportedHandler<SandboxGateEnv>;
