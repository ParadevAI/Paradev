import { db } from "@superset/db/client";
import { pluginOauthClients } from "@superset/db/schema";
import { getBrowserApiUrl } from "@superset/shared/browser-api-url";
import type { ConnectorMethod } from "@superset/shared/connectors";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { withOwnDomainTwins } from "@superset/shared/own-domains";
import { and, asc, eq, inArray } from "drizzle-orm";
import { env } from "../../env";
import { decryptOptional, encryptOptional } from "../../router/plugins/crypto";
import { credentialFetch } from "../../router/plugins/manifest";
import type { DiscoveredServer } from "./discovery";

export interface ClientIdentity {
	clientId: string;
	clientSecret?: string;
	authentication?: "basic" | "post";
}

/**
 * Which client a token request goes out as. A new grant takes any client
 * registered for the scopes it asks for. A grant already issued is bound to its
 * client: `null` is a code whose flow did not carry it. A stored grant from
 * before client ids were recorded names none; `refused` is the client the
 * server already turned down for it.
 */
export type ClientFor =
	| { newGrant: true }
	| { issuedTo: string | null }
	| { unrecordedGrant: true; refused?: string };

/** The client a grant was issued to no longer exists, so the grant cannot be refreshed. */
export class ForgottenClientError extends Error {
	constructor(issuer: string, clientId: string) {
		super(`${issuer} client ${clientId} is no longer registered.`);
		this.name = "ForgottenClientError";
	}
}

// Firecrawl and Resend reject a metadata document whose redirect URIs are on
// another host than its client_id, so both live on the browser API origin.
export function clientMetadataUrl(connectorSlug: string): string {
	return `${getBrowserApiUrl(env)}/api/connectors/${connectorSlug}/client-metadata`;
}

// Every grant from before client ids were recorded was issued by the
// superset.sh API; paradev.com began to serve after that.
const UNRECORDED_GRANT_ROOT = "superset.sh";

function unrecordedGrantMetadataUrl(metadataUrl: string): string {
	return (
		withOwnDomainTwins([metadataUrl]).find((url) =>
			new URL(url).hostname.endsWith(`.${UNRECORDED_GRANT_ROOT}`),
		) ?? metadataUrl
	);
}

export function redirectUriFor(connectorSlug: string): string {
	return `${getBrowserApiUrl(env)}/api/connectors/callback/${connectorSlug}`;
}

export function issuedGrantRedirectUris(
	connectorSlug: string,
	redirectUri = redirectUriFor(connectorSlug),
): string[] {
	return withOwnDomainTwins([
		redirectUri,
		`${env.NEXT_PUBLIC_API_URL}/api/connectors/callback/${connectorSlug}`,
	]);
}

type DeclaredAuthMethod = ConnectorMethod["token_request_auth_method"];

function pickAuthMethod(
	supported: string[] | undefined,
	issuer: string,
	declared: DeclaredAuthMethod,
): "client_secret_post" | "client_secret_basic" | "none" {
	if (declared) return declared;
	const methods = supported ?? ["client_secret_basic"];
	if (methods.includes("client_secret_post")) return "client_secret_post";
	if (methods.includes("client_secret_basic")) return "client_secret_basic";
	// Registering as `none` against a server that never offered it yields a
	// public client whose token requests it will reject, far from here.
	if (!methods.includes("none")) {
		throw new Error(
			`${issuer} supports none of the client authentication methods Paradev can use (it advertises ${methods.join(", ")}).`,
		);
	}
	return "none";
}

/** Only ask for what the server grants; requesting refresh_token blindly can fail registration. */
function pickGrantTypes(supported: string[] | undefined): string[] {
	if (!supported) return ["authorization_code", "refresh_token"];
	return ["authorization_code", "refresh_token"].filter((grant) =>
		supported.includes(grant),
	);
}

function authenticationFor(
	method: string | null | undefined,
): "basic" | "post" | undefined {
	if (method === "client_secret_post") return "post";
	if (method === "client_secret_basic") return "basic";
	return undefined;
}

type StoredClientRow = typeof pluginOauthClients.$inferSelect;

function unexpired(row: StoredClientRow): boolean {
	return !row.clientSecretExpiresAt || row.clientSecretExpiresAt > new Date();
}

async function storedClient(
	issuer: string,
	redirectUri: string | string[],
	declared: DeclaredAuthMethod,
	pick: { clientId: string } | { coveringScopes: string[] } | { legacy: true },
): Promise<ClientIdentity | null> {
	const rows = await db
		.select()
		.from(pluginOauthClients)
		.where(
			and(
				eq(pluginOauthClients.issuer, issuer),
				Array.isArray(redirectUri)
					? inArray(pluginOauthClients.redirectUri, redirectUri)
					: eq(pluginOauthClients.redirectUri, redirectUri),
			),
		)
		.orderBy(asc(pluginOauthClients.createdAt));

	const row =
		"clientId" in pick
			? rows.find((candidate) => candidate.clientId === pick.clientId)
			: "legacy" in pick
				? // A grant from before client ids were recorded was issued to the row
					// from before scopes were. Moving it to a newer client only earns
					// invalid_client, which would then forget that newer, healthy client.
					rows.find(
						(candidate) => candidate.scopes === null && unexpired(candidate),
					)
				: // A row from before scopes were recorded covers none, so a connector
					// asking for any scope registers afresh rather than reuse a client
					// the server may reject them for.
					rows.find(
						(candidate) =>
							unexpired(candidate) &&
							authenticates(candidate, declared) &&
							pick.coveringScopes.every((scope) =>
								candidate.scopes?.includes(scope),
							),
					);
	if (!row) return null;
	return identity(
		row.clientId,
		await decryptOptional(row.clientSecret),
		row.tokenEndpointAuthMethod,
		declared,
	);
}

function authenticates(
	row: StoredClientRow,
	declared: DeclaredAuthMethod,
): boolean {
	return (
		!declared ||
		!authenticationFor(row.tokenEndpointAuthMethod) ||
		row.tokenEndpointAuthMethod === declared
	);
}

function identity(
	clientId: string,
	secret: string | null | undefined,
	tokenEndpointAuthMethod: string | null,
	declared: DeclaredAuthMethod,
): ClientIdentity {
	const authentication = authenticationFor(
		secret && declared ? declared : tokenEndpointAuthMethod,
	);
	return {
		clientId,
		...(secret ? { clientSecret: secret } : {}),
		...(authentication ? { authentication } : {}),
	};
}

async function register(
	connectorSlug: string,
	server: DiscoveredServer,
	method: ConnectorMethod,
	redirectUri: string,
): Promise<ClientIdentity> {
	const endpoint = server.metadata.registration_endpoint;
	if (!endpoint) {
		throw new Error(
			`${server.issuer} supports neither a client id metadata document nor dynamic client registration, so the "${connectorSlug}" connector cannot obtain a client. Give it a static authorization_url, token_url, and requires_env instead.`,
		);
	}

	const tokenEndpointAuthMethod = pickAuthMethod(
		server.metadata.token_endpoint_auth_methods_supported,
		server.issuer,
		method.token_request_auth_method,
	);
	const response = await credentialFetch(
		endpoint,
		{
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json",
			},
			body: JSON.stringify({
				client_name: "Paradev",
				client_uri: CANONICAL_URLS.MARKETING,
				redirect_uris: [redirectUri],
				grant_types: pickGrantTypes(server.metadata.grant_types_supported),
				response_types: ["code"],
				application_type: "web",
				token_endpoint_auth_method: tokenEndpointAuthMethod,
				...(method.scopes?.length
					? { scope: method.scopes.join(method.scope_separator ?? " ") }
					: {}),
			}),
		},
		"client registration",
	);

	if (!response.ok) {
		throw new Error(
			`Dynamic client registration with ${server.issuer} failed: ${response.status} ${await response.text()}`,
		);
	}

	const payload = (await response.json()) as {
		client_id?: string;
		client_secret?: string;
		client_secret_expires_at?: number;
		registration_access_token?: string;
		registration_client_uri?: string;
		token_endpoint_auth_method?: string;
	};
	if (!payload.client_id) {
		throw new Error(
			`${server.issuer} returned no client_id from dynamic client registration.`,
		);
	}

	const resolvedAuthMethod = payload.client_secret
		? (payload.token_endpoint_auth_method ?? tokenEndpointAuthMethod)
		: "none";
	const expiresAt =
		payload.client_secret_expires_at && payload.client_secret_expires_at > 0
			? new Date(payload.client_secret_expires_at * 1000)
			: null;

	const row = {
		clientId: payload.client_id,
		clientSecret: await encryptOptional(payload.client_secret),
		clientSecretExpiresAt: expiresAt,
		registrationAccessToken: await encryptOptional(
			payload.registration_access_token,
		),
		registrationClientUri: payload.registration_client_uri ?? null,
		tokenEndpointAuthMethod: resolvedAuthMethod,
		// What was asked for, not what the response echoes: a server that grants
		// less would otherwise send every connect into another registration.
		scopes: method.scopes ?? [],
	};

	await db
		.insert(pluginOauthClients)
		.values({ issuer: server.issuer, redirectUri, ...row })
		.onConflictDoUpdate({
			target: [
				pluginOauthClients.issuer,
				pluginOauthClients.redirectUri,
				pluginOauthClients.clientId,
			],
			set: row,
		});

	return identity(
		payload.client_id,
		payload.client_secret,
		resolvedAuthMethod,
		method.token_request_auth_method,
	);
}

const CLIENT_REJECTION =
	/invalid_client|(unrecognized|unknown|unregistered|invalid)[ _]client|client(_id)?( is)? not (found|registered|recognized)/i;
const PROBE_TIMEOUT_MS = 5000;
const PROBE_CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

// A server may delete a registration it issued (Supabase does when the first
// approval takes over 15 minutes), and says so only on its authorize page.
async function authorizationRejectsClient(
	server: DiscoveredServer,
	client: ClientIdentity,
	redirectUri: string,
	method: ConnectorMethod,
): Promise<boolean> {
	const url = new URL(server.metadata.authorization_endpoint);
	url.searchParams.set("client_id", client.clientId);
	url.searchParams.set("redirect_uri", redirectUri);
	url.searchParams.set("response_type", "code");
	url.searchParams.set("state", "probe");
	url.searchParams.set("code_challenge", PROBE_CODE_CHALLENGE);
	url.searchParams.set("code_challenge_method", "S256");
	if (method.scopes?.length)
		url.searchParams.set(
			"scope",
			method.scopes.join(method.scope_separator ?? " "),
		);
	try {
		const response = await fetch(url, {
			method: "GET",
			redirect: "manual",
			signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
		});
		if (response.status < 400 || response.status >= 500) return false;
		return CLIENT_REJECTION.test((await response.text()).slice(0, 2000));
	} catch {
		return false;
	}
}

const registering = new Map<string, Promise<ClientIdentity>>();

export async function resolveClientIdentity(
	connectorSlug: string,
	server: DiscoveredServer,
	method: ConnectorMethod,
	redirectUri: string,
	client: ClientFor,
): Promise<ClientIdentity> {
	const metadataUrl = clientMetadataUrl(connectorSlug);
	const issuedTo = "issuedTo" in client ? client.issuedTo : null;
	const declared = method.token_request_auth_method;
	if (issuedTo && withOwnDomainTwins([metadataUrl]).includes(issuedTo))
		return { clientId: issuedTo };
	if (issuedTo) {
		const bound = await storedClient(
			server.issuer,
			issuedGrantRedirectUris(connectorSlug, redirectUri),
			declared,
			{
				clientId: issuedTo,
			},
		);
		if (!bound) throw new ForgottenClientError(server.issuer, issuedTo);
		return bound;
	}

	const usesMetadataDocument =
		server.metadata.client_id_metadata_document_supported &&
		new URL(metadataUrl).protocol === "https:";

	const scopes = method.scopes ?? [];
	if (!("newGrant" in client)) {
		const refused = "unrecordedGrant" in client ? client.refused : undefined;
		const document =
			"unrecordedGrant" in client
				? unrecordedGrantMetadataUrl(metadataUrl)
				: metadataUrl;
		if (usesMetadataDocument && refused !== document)
			return { clientId: document };
		// Registering here would hand the grant a client its tokens were never issued to.
		const legacy = await storedClient(
			server.issuer,
			issuedGrantRedirectUris(connectorSlug, redirectUri),
			declared,
			{
				legacy: true,
			},
		);
		if (!legacy || legacy.clientId === refused)
			throw new ForgottenClientError(server.issuer, "(unrecorded)");
		return legacy;
	}
	if (usesMetadataDocument) return { clientId: metadataUrl };

	const existing = await storedClient(server.issuer, redirectUri, declared, {
		coveringScopes: scopes,
	});
	if (existing) {
		if (
			!(await authorizationRejectsClient(server, existing, redirectUri, method))
		)
			return existing;
		await forgetClient(server.issuer, redirectUri, existing.clientId);
	}

	const key = `${server.issuer}\n${redirectUri}\n${scopes.join(" ")}`;
	const pending = registering.get(key);
	if (pending) return await pending;

	const attempt = register(connectorSlug, server, method, redirectUri).finally(
		() => registering.delete(key),
	);
	registering.set(key, attempt);
	return await attempt;
}

export async function forgetClient(
	issuer: string,
	redirectUri: string | string[],
	clientId: string,
): Promise<void> {
	await db
		.delete(pluginOauthClients)
		.where(
			and(
				eq(pluginOauthClients.issuer, issuer),
				Array.isArray(redirectUri)
					? inArray(pluginOauthClients.redirectUri, redirectUri)
					: eq(pluginOauthClients.redirectUri, redirectUri),
				eq(pluginOauthClients.clientId, clientId),
			),
		);
}
