import { db } from "@superset/db/client";
import { connections, type SelectConnection } from "@superset/db/schema";
import type { ConnectorMethod } from "@superset/shared/connectors";
import { and, eq, isNull, or } from "drizzle-orm";
import {
	decryptOptional,
	decryptSecret,
	encryptOptional,
	encryptSecret,
} from "../../router/plugins/crypto";
import { credentialFetch } from "../../router/plugins/manifest";
import {
	type PluginDisconnectCause,
	sendPluginDisconnected,
	type TokenRefusal,
} from "../plugin-activation";
import { identifiesAccount } from "./account-identity";
import {
	type ClientFor,
	ForgottenClientError,
	forgetClient,
	issuedGrantRedirectUris,
	redirectUriFor,
} from "./client-identity";
import {
	connectorMethod,
	type ResolvedEndpoints,
	requireConnector,
	resolveEndpoints,
} from "./index";
import { type ReleaseRefreshLock, refreshLock } from "./refresh-lock";

const DEFAULT_EXPIRY_BUFFER_SECONDS = 60;
const RACE_SETTLE_MS = 1000;
const LOCK_RETRY_MS = 250;
const LOCK_ATTEMPTS = 48;
export const NEEDS_REAUTH = "needs_reauth";

/** Google and Linear record the refused sign-in itself, the other connectors `needs_reauth`. */
const EXPIRED_SIGN_IN = new Set<string | null>([
	NEEDS_REAUTH,
	"invalid_grant",
	"no_refresh_token",
]);

/** Whether a connection ended because its sign-in expired, not because someone disconnected it. */
export const isSignInExpired = (connection: {
	disconnectedAt: Date | null;
	disconnectReason: string | null;
}): boolean =>
	connection.disconnectedAt !== null &&
	EXPIRED_SIGN_IN.has(connection.disconnectReason);

export class UnrefreshableConnectionError extends Error {
	constructor(connector: string) {
		super(
			`The ${connector} connection expired and carries no refresh token; reconnect it.`,
		);
		this.name = "UnrefreshableConnectionError";
	}
}

/**
 * The token endpoint was unreachable, answered 5xx or 429, or sent a body that
 * is not JSON; or the refresh lock could not be taken, so a refresh that must
 * hold it did not run. The connection is not
 * known to be bad, so it must not be disconnected or reported as needing
 * reauthorization — the caller is expected to surface this as a bad gateway.
 */
export class ConnectorUnavailableError extends Error {
	constructor(
		readonly connector: string,
		detail: string,
		component = "token endpoint",
	) {
		super(`The ${connector} ${component} is unavailable: ${detail}`);
		this.name = "ConnectorUnavailableError";
	}
}

function expiringSoon(expiresAt: Date | null, bufferSeconds: number): boolean {
	if (!expiresAt) return false;
	return expiresAt.getTime() - Date.now() <= bufferSeconds * 1000;
}

function live(id: string) {
	return and(eq(connections.id, id), isNull(connections.disconnectedAt));
}

async function readConnection(id: string): Promise<SelectConnection | null> {
	const [row] = await db.select().from(connections).where(live(id)).limit(1);
	return row ?? null;
}

/**
 * A connection that cannot be refreshed stays a row: marking it here is what
 * lets `connectors.status` say "Reconnect" rather than "Connect", instead of
 * every caller rediscovering the failure. `upsertConnection` clears both
 * fields when the user reconnects.
 */
export async function markNeedsReauth(
	id: string,
	why: { cause: PluginDisconnectCause; refusal?: TokenRefusal },
	storedAccessToken?: string,
): Promise<void> {
	const [marked] = await db
		.update(connections)
		.set({ disconnectedAt: new Date(), disconnectReason: NEEDS_REAUTH })
		.where(
			storedAccessToken === undefined
				? live(id)
				: and(live(id), eq(connections.accessToken, storedAccessToken)),
		)
		.returning();
	if (marked) sendPluginDisconnected(marked, { reason: NEEDS_REAUTH, ...why });
}

type RefreshDue = (current: SelectConnection) => boolean;
interface RefreshTiming {
	raceSettleMs?: number;
	lockRetryMs?: number;
}

const inFlight = new Map<string, Promise<SelectConnection>>();

function sharedRefresh(
	row: SelectConnection,
	method: ConnectorMethod,
	due: RefreshDue,
	{ raceSettleMs = RACE_SETTLE_MS, lockRetryMs = LOCK_RETRY_MS }: RefreshTiming,
): Promise<SelectConnection> {
	const load = lockedRefresh(
		row,
		method,
		due,
		raceSettleMs,
		lockRetryMs,
	).finally(() => {
		inFlight.delete(row.id);
	});
	inFlight.set(row.id, load);
	return load;
}

export async function ensureFreshConnection(
	row: SelectConnection,
	timing: RefreshTiming = {},
): Promise<SelectConnection> {
	const connector = requireConnector(row.connector);
	const method = connectorMethod(
		connector,
		row.authMethod as never as undefined,
	);
	if (method.type !== "oauth2") return row;

	const buffer =
		method.token_expiration_buffer ?? DEFAULT_EXPIRY_BUFFER_SECONDS;
	if (!expiringSoon(row.tokenExpiresAt, buffer)) return row;

	// Concurrent requests for one connection nearly always land in the same
	// process, so collapsing them here is what keeps the token endpoint from
	// being asked the same question N times.
	const pending = inFlight.get(row.id);
	if (pending) return await pending;

	return await sharedRefresh(
		row,
		method,
		(current) => expiringSoon(current.tokenExpiresAt, buffer),
		timing,
	);
}

export async function renewRejectedConnection(
	row: SelectConnection,
	timing: RefreshTiming = {},
): Promise<SelectConnection | null> {
	const connector = requireConnector(row.connector);
	const method = connectorMethod(
		connector,
		row.authMethod as never as undefined,
	);
	if (method.type !== "oauth2" || !row.refreshToken) return null;

	const renewedBy = (settled: SelectConnection | null) =>
		settled && settled.accessToken !== row.accessToken ? settled : null;

	const pending = inFlight.get(row.id);
	const already = pending && renewedBy(await pending.catch(() => null));
	if (already) return already;

	try {
		return renewedBy(
			await sharedRefresh(
				row,
				method,
				(current) => current.accessToken === row.accessToken,
				timing,
			),
		);
	} catch (error) {
		if (error instanceof UnrefreshableConnectionError) return null;
		throw error;
	}
}

/**
 * Rotating refresh tokens are single-use, so two processes must not redeem the
 * same one. A process that cannot take the lock waits for the holder, then
 * `refresh` finds the row already fresh. When the wait runs out the holder may
 * still be redeeming, so this fails as unavailable instead of redeeming too.
 *
 * When the lock cannot be asked about at all, a dynamic client does not
 * redeem: those are OAuth 2.1 public clients, whose servers rotate refresh
 * tokens and may revoke the whole grant on reuse. It adopts a row another
 * process already refreshed, or fails as unavailable at once. A static
 * client's refresh runs unlocked and relies on the compare-and-swap in `store`.
 */
async function lockedRefresh(
	row: SelectConnection,
	method: ConnectorMethod,
	due: RefreshDue,
	raceSettleMs: number,
	lockRetryMs: number,
): Promise<SelectConnection> {
	let release: ReleaseRefreshLock | null = null;
	for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
		const taken = await refreshLock.acquire(row.id);
		if (taken && "unavailable" in taken) {
			if (method.type === "oauth2" && method.client === "dynamic") {
				taken.release();
				return await refreshedElsewhere(row, due);
			}
			release = taken.release;
			break;
		}
		release = taken;
		if (release) break;
		await new Promise((resolve) => setTimeout(resolve, lockRetryMs));
	}
	if (!release) {
		throw new ConnectorUnavailableError(
			row.connector,
			"another refresh is still running",
			"refresh lock",
		);
	}
	try {
		return await refresh(row, due, raceSettleMs);
	} finally {
		release();
	}
}

async function refreshedElsewhere(
	row: SelectConnection,
	due: RefreshDue,
): Promise<SelectConnection> {
	const current = await readConnection(row.id);
	if (!current) return row;
	if (!due(current)) return current;
	throw new ConnectorUnavailableError(
		row.connector,
		"try again shortly",
		"refresh lock",
	);
}

/**
 * Deliberately not wrapped in a transaction. The token endpoint is a third
 * party on the other side of the internet, and holding a pooled connection
 * across that call means one slow identity provider drains the pool for every
 * unrelated query in the process. Mutual exclusion comes from the in-flight map
 * above within a process and from `lockedRefresh` across them. The
 * compare-and-swap in `store` covers a refresh that ran without the shared
 * lock: a refresh that loses the race adopts whichever row `reconcile` finds
 * live.
 */
async function refresh(
	row: SelectConnection,
	due: RefreshDue,
	raceSettleMs: number,
): Promise<SelectConnection> {
	const current = await readConnection(row.id);
	if (!current) return row;
	if (!due(current)) return current;

	const refreshToken = await decryptOptional(current.refreshToken);
	if (!refreshToken) {
		await markNeedsReauth(
			current.id,
			{ cause: "no_refresh_token" },
			current.accessToken,
		);
		throw new UnrefreshableConnectionError(current.connector);
	}

	const connector = requireConnector(current.connector);
	const method = connectorMethod(
		connector,
		current.authMethod as never as undefined,
	);
	const endpointsAs = (client: ClientFor) =>
		resolveEndpoints(
			current.connector,
			method,
			redirectUriFor(current.connector),
			client,
		);
	// The refresh token is bound to the client it was issued to; any other one,
	// even for the same server, gets invalid_client.
	let endpoints = await endpointsAs(
		current.oauthClientId
			? { issuedTo: current.oauthClientId }
			: { unrecordedGrant: true },
	).catch(async (error: unknown) => {
		if (!(error instanceof ForgottenClientError)) throw error;
		await markNeedsReauth(
			current.id,
			{ cause: "client_forgotten" },
			current.accessToken,
		);
		throw new UnrefreshableConnectionError(current.connector);
	});
	let redemption = await redeem(current, endpoints, refreshToken, "refresh");
	if (redemption.kind === "rejected") {
		// Rotating refresh tokens are single-use: when another process redeemed
		// ours first, the rejection means we lost the race, not that the grant died.
		const winner = await racedRefresh(current, raceSettleMs);
		if (winner) return winner;

		const otherPossibleClient =
			!current.oauthClientId && endpoints.issuer
				? await endpointsAs({
						unrecordedGrant: true,
						refused: endpoints.clientId,
					}).catch((error: unknown) => {
						if (error instanceof ForgottenClientError) return null;
						throw error;
					})
				: null;
		const retry = otherPossibleClient
			? await redeem(current, otherPossibleClient, refreshToken, "refresh")
			: null;
		if (!otherPossibleClient || retry?.kind !== "issued") {
			if (endpoints.issuer && redemption.oauthError === "invalid_client")
				await forgetClient(
					endpoints.issuer,
					issuedGrantRedirectUris(current.connector),
					endpoints.clientId,
				);
			await markNeedsReauth(
				current.id,
				{ cause: "refresh_refused", refusal: redemption.refusal },
				current.accessToken,
			);
			throw new UnrefreshableConnectionError(current.connector);
		}
		endpoints = otherPossibleClient;
		redemption = retry;
	}

	const updated = await store(
		current,
		redemption.tokens,
		refreshToken,
		!current.oauthClientId && endpoints.issuer ? endpoints.clientId : undefined,
	);
	if (updated) return updated;

	// Zero rows means another process refreshed between our read and our write.
	const winner = await readConnection(current.id);
	if (!winner) return current;
	const ours = identifiesAccount(method)
		? { tokens: redemption.tokens, redeemedToken: refreshToken }
		: null;
	return await reconcile(winner, endpoints, ours);
}

interface HeldTokens {
	tokens: IssuedTokens;
	redeemedToken: string;
}

/**
 * `ours` is null when the connector's identity cannot tell accounts apart: the
 * winner may then be a reconnect's new grant on the same row, which our tokens
 * must never replace. A winner issued to another client is a reconnect too:
 * our client cannot redeem its refresh token, so the refusal says nothing.
 */
async function reconcile(
	winner: SelectConnection,
	endpoints: ResolvedEndpoints,
	ours: HeldTokens | null,
): Promise<SelectConnection> {
	if (winner.oauthClientId && winner.oauthClientId !== endpoints.clientId)
		return winner;
	const winnerToken = await decryptOptional(winner.refreshToken);
	if (!winnerToken) return winner;

	let check: Redemption;
	try {
		check = await redeem(winner, endpoints, winnerToken, "reconcile check");
	} catch (error) {
		if (error instanceof ConnectorUnavailableError) return winner;
		throw error;
	}
	const held =
		check.kind === "issued"
			? { tokens: check.tokens, redeemedToken: winnerToken }
			: ours;
	if (!held) return winner;
	const kept =
		check.kind === "issued" || check.oauthError === "invalid_grant"
			? await store(winner, held.tokens, held.redeemedToken)
			: undefined;
	if (kept) return kept;

	const latest = await readConnection(winner.id);
	if (!latest || latest.refreshToken === winner.refreshToken) return winner;
	return await reconcile(latest, endpoints, ours && held);
}

type IssuedTokens = Record<string, unknown> & { access_token: string };

type Redemption =
	| { kind: "issued"; tokens: IssuedTokens }
	| {
			kind: "rejected";
			oauthError: string | undefined;
			refusal: TokenRefusal;
	  };

async function redeem(
	connection: SelectConnection,
	endpoints: ResolvedEndpoints,
	refreshToken: string,
	attempt: "refresh" | "reconcile check",
): Promise<Redemption> {
	const { clientId, clientSecret } = endpoints;
	const body = new URLSearchParams({
		grant_type: "refresh_token",
		refresh_token: refreshToken,
	});
	const headers: Record<string, string> = {
		"Content-Type": "application/x-www-form-urlencoded",
		Accept: "application/json",
	};
	if (endpoints.authentication === "basic")
		headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
	else {
		body.set("client_id", clientId);
		if (clientSecret) body.set("client_secret", clientSecret);
	}
	if (endpoints.resource) body.set("resource", endpoints.resource);

	let response: Response;
	try {
		response = await credentialFetch(
			endpoints.tokenEndpoint,
			{ method: "POST", headers, body },
			`Connector "${connection.connector}" refresh`,
		);
	} catch (error) {
		throw new ConnectorUnavailableError(
			connection.connector,
			error instanceof Error ? error.message : String(error),
		);
	}
	// A server that is failing tells us nothing about the token; treating it as
	// expired would disconnect a good connection over someone else's outage.
	if (response.status >= 500) {
		throw new ConnectorUnavailableError(
			connection.connector,
			`${response.status} ${response.statusText}`,
		);
	}
	const parsed: unknown = await response.json().catch(() => null);
	const payload =
		parsed && typeof parsed === "object"
			? (parsed as Record<string, unknown>)
			: null;
	if (payload && response.ok && typeof payload.access_token === "string")
		return { kind: "issued", tokens: payload as IssuedTokens };

	const refusal: TokenRefusal = {
		status: response.status,
		oauthError: typeof payload?.error === "string" ? payload.error : undefined,
		description:
			typeof payload?.error_description === "string"
				? payload.error_description.slice(0, 200)
				: undefined,
	};
	console.warn(`[connectors/${connection.connector}] ${attempt} refused`, {
		connectionId: connection.id,
		...refusal,
	});
	if (response.status === 429 || !payload) {
		throw new ConnectorUnavailableError(
			connection.connector,
			`${response.status} ${response.statusText}`,
		);
	}
	return { kind: "rejected", oauthError: refusal.oauthError, refusal };
}

async function store(
	base: SelectConnection,
	tokens: IssuedTokens,
	redeemedToken: string,
	issuedTo?: string,
): Promise<SelectConnection | undefined> {
	const expiresIn = tokens.expires_in;
	const [updated] = await db
		.update(connections)
		.set({
			accessToken: await encryptSecret(tokens.access_token),
			refreshToken:
				typeof tokens.refresh_token === "string"
					? await encryptSecret(tokens.refresh_token)
					: await encryptOptional(redeemedToken),
			tokenExpiresAt:
				typeof expiresIn === "number"
					? new Date(Date.now() + expiresIn * 1000)
					: null,
			disconnectedAt: null,
			disconnectReason: null,
			...(issuedTo ? { oauthClientId: issuedTo } : {}),
		})
		.where(
			and(
				eq(connections.id, base.id),
				// A racing loser may have marked this generation before we wrote it.
				or(
					isNull(connections.disconnectedAt),
					eq(connections.disconnectReason, NEEDS_REAUTH),
				),
				eq(connections.accessToken, base.accessToken),
				base.tokenExpiresAt
					? eq(connections.tokenExpiresAt, base.tokenExpiresAt)
					: isNull(connections.tokenExpiresAt),
			),
		)
		.returning();
	return updated;
}

async function racedRefresh(
	current: SelectConnection,
	settleMs: number,
): Promise<SelectConnection | null> {
	for (const wait of [0, settleMs]) {
		if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
		const latest = await readConnection(current.id);
		if (latest && latest.accessToken !== current.accessToken) return latest;
	}
	return null;
}

export async function connectionAccessToken(
	row: SelectConnection,
): Promise<string> {
	const fresh = await ensureFreshConnection(row);
	return await decryptSecret(fresh.accessToken);
}
