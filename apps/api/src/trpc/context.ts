import * as Sentry from "@sentry/nextjs";
import { acceptsUserToken } from "@superset/auth/account-access";
import {
	adminMcpUrl,
	auth,
	getRequestSession,
	type Session,
} from "@superset/auth/server";
import { db } from "@superset/db/client";
import * as authSchema from "@superset/db/schema/auth";
import { CLI_OAUTH_CLIENT_IDS } from "@superset/shared/constants";
import { SANDBOX_API_CREDENTIAL_HEADER } from "@superset/shared/sandbox/gate";
import {
	acceptedAudiences,
	verifyUserBearer,
} from "@superset/shared/verify-jwt";
import { createTRPCContext } from "@superset/trpc";
import {
	resolveSandboxCaller,
	type SandboxCaller,
	sandboxCredentialWorkspaceId,
} from "@superset/trpc/lib/sandbox";
import { eq } from "drizzle-orm";
import { env } from "@/env";

const apiUrl = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");

const TRUSTED_API_CLIENTS = new Set(CLI_OAUTH_CLIENT_IDS);

function looksLikeJwt(token: string): boolean {
	const parts = token.split(".");
	return parts.length === 3 && parts.every(Boolean);
}

async function sessionFromUserToken(
	headers: Headers,
	audience: string[],
	isTrustedClient: (clientId: string) => boolean,
): Promise<Session | null> {
	const authorization = headers.get("authorization");
	const match = authorization?.match(/^Bearer\s+(.+)$/i);
	const token = match?.[1];
	if (!token || !looksLikeJwt(token)) return null;

	const payload = await verifyUserBearer(token, apiUrl, audience);
	if (!payload || !(await acceptsUserToken(payload))) return null;

	const authorizedClientId =
		typeof payload.azp === "string" ? payload.azp : null;
	if (authorizedClientId && !isTrustedClient(authorizedClientId)) return null;

	const userId = payload.sub;
	const user = await db.query.users.findFirst({
		where: eq(authSchema.users.id, userId),
	});
	if (!user) return null;

	const activeOrganizationId =
		typeof payload.organizationId === "string" ? payload.organizationId : null;
	const organizationIds = Array.isArray(payload.organizationIds)
		? payload.organizationIds
		: undefined;

	const sessionId = typeof payload.sid === "string" ? payload.sid : userId;

	return {
		user,
		session: {
			id: sessionId,
			userId,
			activeOrganizationId,
			organizationIds,
			expiresAt: new Date(((payload.exp as number) ?? 0) * 1000),
			token: token,
			ipAddress: null,
			userAgent: null,
			createdAt: new Date(((payload.iat as number) ?? 0) * 1000),
			updatedAt: new Date(((payload.iat as number) ?? 0) * 1000),
		},
	} as unknown as Session;
}

const sessionFromOAuthBearer = (headers: Headers) =>
	sessionFromUserToken(headers, acceptedAudiences(apiUrl), (clientId) =>
		TRUSTED_API_CLIENTS.has(clientId),
	);

/**
 * The person behind a token issued for the admin MCP server. Its clients
 * register themselves, so any client id is accepted: use it only where the
 * admin MCP server calls on, never in `createContext`.
 */
export const sessionFromAdminMcpToken = async (headers: Headers) =>
	adminMcpUrl ? sessionFromUserToken(headers, [adminMcpUrl], () => true) : null;

/**
 * A cloud workspace calling for itself. The credential arrives on the header
 * the sandbox firewall adds, so nothing in the box ever held it; the session
 * built here is the workspace creator's, and `sandboxCaller` is what narrows
 * the procedures it can reach.
 */
async function sessionFromSandboxCredential(
	headers: Headers,
): Promise<{ session: Session; caller: SandboxCaller } | null> {
	const caller = await resolveSandboxCaller(
		headers.get(SANDBOX_API_CREDENTIAL_HEADER),
	);
	if (!caller) return null;
	const user = await db.query.users.findFirst({
		where: eq(authSchema.users.id, caller.userId),
	});
	if (!user) return null;
	const now = new Date();
	return {
		caller,
		session: {
			user,
			session: {
				id: `sandbox:${caller.workspaceId}`,
				userId: caller.userId,
				activeOrganizationId: caller.organizationId,
				expiresAt: new Date(now.getTime() + 60_000),
				token: "",
				ipAddress: null,
				userAgent: null,
				createdAt: now,
				updatedAt: now,
			},
		} as unknown as Session,
	};
}

export const createContext = async ({
	req,
}: {
	req: Request;
	resHeaders: Headers;
}) => {
	let session = await getRequestSession(req.headers);

	if (!session) {
		session = await sessionFromOAuthBearer(req.headers);
	}

	const sandbox = session
		? null
		: await sessionFromSandboxCredential(req.headers);
	if (sandbox) session = sandbox.session;

	const context = createTRPCContext({
		session,
		auth,
		headers: req.headers,
		sandboxCaller: sandbox?.caller ?? null,
		sandboxWorkspaceId: await sandboxCredentialWorkspaceId(
			req.headers.get(SANDBOX_API_CREDENTIAL_HEADER),
		),
	});

	if (context.client) {
		Sentry.setTag(
			"client",
			`${context.client.product}/${context.client.version}`,
		);
	}

	return context;
};
