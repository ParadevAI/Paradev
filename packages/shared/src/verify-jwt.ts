import {
	createRemoteJWKSet,
	decodeJwt,
	decodeProtectedHeader,
	errors,
	type JWTPayload,
	jwtVerify,
} from "jose";
import { withOwnDomainTwins } from "./own-domains";

/** The claims the Workers act on. `scope` is set only on tokens the API mints for itself. */
export interface AuthContext {
	sub: string;
	organizationIds: string[];
	/** Absent on tokens minted before the claim existed, and on OAuth and service tokens. */
	teamIds: string[];
	scope?: string;
	name?: string | null;
	image?: string | null;
}

const jwksByUrl = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJWKS(authUrl: string): ReturnType<typeof createRemoteJWKSet> {
	let jwks = jwksByUrl.get(authUrl);
	if (!jwks) {
		jwks = createRemoteJWKSet(new URL("/api/auth/jwks", authUrl));
		jwksByUrl.set(authUrl, jwks);
	}
	return jwks;
}

/** The addresses the product API accepts as a token's audience. */
const productAudiences = (apiUrl: string): string[] => [
	apiUrl,
	`${apiUrl}/`,
	`${apiUrl}/api/v2/agent/mcp`,
	`${apiUrl}/mcp`,
];

/** Twins stay accepted while tokens minted for either host are alive. */
export const acceptedAudiences = (apiUrl: string): string[] =>
	withOwnDomainTwins([apiUrl]).flatMap(productAudiences);

const acceptedIssuers = (apiUrl: string): string[] =>
	withOwnDomainTwins([apiUrl]);

/** A browser host signs as itself only if every verifier accepts it as an issuer. */
export const tokenIssuer = (apiUrl: string, browserApiUrl: string): string =>
	acceptedIssuers(apiUrl).includes(browserApiUrl) ? browserApiUrl : apiUrl;

/**
 * Verify a user JWT the API at `authUrl` or its twin issued, addressed to one
 * of `audience`. Keys always come from `authUrl`. An
 * expired token is silent; any other failure is logged with only the token's
 * key id and issuer (the payload carries plaintext emails).
 */
export async function verifyUserBearer(
	token: string,
	authUrl: string,
	audience: string[],
	options?: { throwOnKeyOutage: boolean },
): Promise<(JWTPayload & { sub: string }) | null> {
	try {
		const { payload } = await jwtVerify(token, getJWKS(authUrl), {
			issuer: acceptedIssuers(authUrl),
			audience,
		});
		return payload.sub ? { ...payload, sub: payload.sub } : null;
	} catch (error) {
		const code =
			error instanceof Error && "code" in error
				? (error as { code?: string }).code
				: undefined;
		if (code !== "ERR_JWT_EXPIRED") {
			console.warn({
				event: "jwt.verification_failed",
				reason: error instanceof Error ? error.message : String(error),
				code: code ?? null,
				...unverifiedOrigin(token),
			});
		}
		if (
			options?.throwOnKeyOutage &&
			(!(error instanceof errors.JOSEError) ||
				code === errors.JOSEError.code ||
				error instanceof errors.JWKSTimeout ||
				error instanceof errors.JWKSInvalid)
		) {
			throw new WorkerAccessUnavailable();
		}
		return null;
	}
}

function unverifiedOrigin(token: string): {
	kid: string | null;
	iss: string | null;
} {
	let kid: string | null = null;
	let iss: string | null = null;
	try {
		const header = decodeProtectedHeader(token);
		if (typeof header.kid === "string") kid = header.kid;
	} catch {}
	try {
		const payload = decodeJwt(token);
		if (typeof payload.iss === "string") iss = payload.iss;
	} catch {}
	return { kid, iss };
}

// Hono calls getResponse on HTTP errors. Reject the upgrade before the
// handshake: the desktop stops retrying a token on a 4401 close.
export class WorkerAccessUnavailable extends Error {
	getResponse() {
		return new Response(null, {
			status: 503,
			headers: { "Cache-Control": "no-store" },
		});
	}
}

export async function workerAccessAllowed(
	authUrl: string,
	scheme: "Bearer" | "Sandbox" | "Realtime",
	token: string,
) {
	const access = await fetch(new URL("/api/auth/validate-bearer", authUrl), {
		method: "POST",
		headers: { Authorization: `${scheme} ${token}` },
		redirect: "manual",
		signal: AbortSignal.timeout(5000),
	}).catch(() => null);
	if (access?.status === 204) return true;
	if (access?.status === 401 || access?.status === 403) return false;
	throw new WorkerAccessUnavailable();
}

/** The claims a Worker acts on, from a user JWT addressed to the API itself. */
export async function verifyJWT(
	token: string,
	authUrl: string,
): Promise<AuthContext | null> {
	const payload = await verifyUserBearer(token, authUrl, [authUrl], {
		throwOnKeyOutage: true,
	});
	const organizationIds = payload?.organizationIds as string[] | undefined;
	if (!payload || !organizationIds) return null;
	if (!(await workerAccessAllowed(authUrl, "Bearer", token))) return null;
	const teamIds = Array.isArray(payload.teamIds)
		? payload.teamIds.filter((id): id is string => typeof id === "string")
		: [];
	const scope = typeof payload.scope === "string" ? payload.scope : undefined;
	const name = typeof payload.name === "string" ? payload.name : null;
	const image = typeof payload.image === "string" ? payload.image : null;
	return { sub: payload.sub, organizationIds, teamIds, scope, name, image };
}
