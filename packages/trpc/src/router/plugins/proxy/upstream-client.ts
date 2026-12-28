import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
	StreamableHTTPClientTransport,
	StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
	CallToolRequest,
	CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { waitUntil } from "@vercel/functions";
import { credentialFetch } from "../manifest";
import type { ResumableSession, UpstreamSessions } from "./upstream-sessions";

const UPSTREAM_TIMEOUT_MS = 120_000;

export interface UpstreamTarget {
	url: string;
	headers: Record<string, string>;
	/** Set for a URL an untrusted manifest chose; the connection may only reach public addresses. */
	publicOnly?: boolean;
}

export interface UpstreamSession {
	client: Client;
	/** Null when the vendor keeps no session. */
	resumable(): ResumableSession | null;
	close(): Promise<void>;
}

/**
 * A vendor may name the missing scope only in its `WWW-Authenticate` header (RFC 6750), which the
 * SDK's error drops, so the header goes where the error keeps it: the body.
 */
async function withScopeChallenge(response: Response): Promise<Response> {
	const challenge = response.headers.get("www-authenticate") ?? "";
	if (
		response.status !== 403 ||
		!/\berror\s*=\s*"?insufficient_scope\b/i.test(challenge)
	)
		return response;
	const scope = /\bscope\s*=\s*"([^"]*)"/i.exec(challenge)?.[1];
	return Response.json(
		{
			error: "insufficient_scope",
			...(scope ? { scope } : {}),
			message: await response.text().catch(() => ""),
		},
		{ status: 403 },
	);
}

export async function upstreamClient(
	target: UpstreamTarget,
	resume?: ResumableSession,
): Promise<UpstreamSession> {
	const client = new Client({ name: "superset", version: "1.0.0" });
	const transport = new StreamableHTTPClientTransport(new URL(target.url), {
		requestInit: { headers: target.headers },
		sessionId: resume?.sessionId,
		fetch: async (url, init) =>
			withScopeChallenge(
				await credentialFetch(
					String(url),
					init ?? {},
					"mcp",
					UPSTREAM_TIMEOUT_MS,
					{ publicOnly: target.publicOnly },
				),
			),
	});
	await client.connect(transport);
	if (resume) transport.setProtocolVersion(resume.protocolVersion);

	return {
		client,
		resumable() {
			const { sessionId, protocolVersion } = transport;
			return sessionId && protocolVersion
				? { sessionId, protocolVersion }
				: null;
		},
		async close() {
			// close() only aborts our end, so the vendor holds the session open
			// until it expires on its own. The DELETE is what releases it, and a
			// server that refuses one is not a reason to fail the call that just
			// succeeded.
			try {
				await transport.terminateSession();
			} catch {}
			await client.close();
		},
	};
}

// What a vendor answers for a session it has dropped, before it runs the call:
// the SDK puts the response body, a JSON-RPC error, in the message.
function sessionGone(error: unknown): boolean {
	if (!(error instanceof StreamableHTTPError)) return false;
	if (error.code === 404 || error.code === 401) return true;
	return (
		error.code === 400 &&
		(/"code":\s*-32001\b/.test(error.message) ||
			(/"code":\s*-32000\b/.test(error.message) &&
				/not initialized/i.test(error.message)))
	);
}

/** A vendor can read the login only when a session starts, so a new login does not go on in an old one. */
function openedByAnotherLogin(
	stored: ResumableSession,
	grantedAt: number | null,
): boolean {
	return stored.grantedAt !== undefined && stored.grantedAt !== grantedAt;
}

export async function callUpstream(
	target: UpstreamTarget & {
		connectionId: string;
		grant?: { grantedAt: number | null };
	},
	params: CallToolRequest["params"],
	signal: AbortSignal,
	sessions?: UpstreamSessions,
): Promise<CallToolResult> {
	const call = async (session: UpstreamSession) =>
		(await session.client.callTool(params, undefined, {
			signal,
			timeout: UPSTREAM_TIMEOUT_MS,
		})) as CallToolResult;

	const grantedAt = target.grant?.grantedAt ?? null;
	let stored = await sessions?.get(target.connectionId);
	if (sessions && stored && openedByAnotherLogin(stored, grantedAt)) {
		await sessions.drop(target.connectionId);
		waitUntil(
			upstreamClient(target, stored)
				.then((old) => old.close())
				.catch(() => {}),
		);
		stored = null;
	}
	if (sessions && stored) {
		const session = await upstreamClient(target, stored);
		try {
			const result = await call(session);
			await sessions.touch();
			return result;
		} catch (error) {
			if (!sessionGone(error)) throw error;
			await sessions.drop(target.connectionId);
		} finally {
			await session.client.close();
		}
	}

	const session = await upstreamClient(target);
	const resumable = session.resumable();
	const kept =
		sessions && resumable
			? await sessions.claim(target.connectionId, { ...resumable, grantedAt })
			: false;
	try {
		return await call(session);
	} finally {
		await (kept ? session.client.close() : session.close());
	}
}
