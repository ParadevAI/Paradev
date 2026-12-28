import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { db } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as crypto from "../../router/plugins/crypto";
import * as analytics from "../analytics";
import { redirectUriFor } from "./client-identity";
import * as discovery from "./discovery";
import { type RefreshLockResult, refreshLock } from "./refresh-lock";

// A refresh is a token-endpoint call plus what gets written back. A real
// registry connector with a static client is used, so `resolveEndpoints` runs
// for real and reaches no network, and the token endpoint is intercepted at
// `globalThis.fetch`.

let rows: Array<Record<string, unknown>> = [];
let stored: Record<string, unknown> | null = null;
let reads: Array<Record<string, unknown> | null> = [];
let updates: Array<Record<string, unknown>> = [];
let swaps: boolean[] = [];
let written: Array<Record<string, unknown>> = [];
let updateConditions: unknown[][] = [];
let response: { status: number; ok: boolean; body: unknown } | null = null;
let fetchError: Error | null = null;
let tokenRequests: URLSearchParams[] = [];
let oauthClients: Array<Record<string, unknown>> = [];
let lockAnswers: RefreshLockResult[] = [];
let lockAttempts: string[] = [];

let events: Array<{
	event: string;
	distinctId: string;
	properties: Record<string, unknown>;
}> = [];

let metadataDocuments = false;
let limits: number[] = [];
let clientQueryParams: unknown[] = [];
let deletedClientParams: unknown[] = [];
const dialect = new PgDialect();

// `refresh` re-reads one row by id; the lookups read two to detect a second.
// The stored dynamic clients are read whole, ordered, with no limit.
const selectChain = {
	from: () => selectChain,
	where: (condition: SQL) => {
		clientQueryParams = dialect.sqlToQuery(condition).params;
		return selectChain;
	},
	orderBy: () =>
		Object.assign(
			Promise.resolve(
				oauthClients.filter(
					(row) =>
						clientQueryParams.includes(row.issuer) &&
						clientQueryParams.includes(row.redirectUri),
				),
			),
			{ limit: selectChain.limit },
		),
	limit: (n: number) => {
		limits.push(n);
		if (rows.length) return Promise.resolve(rows.slice(0, n));
		if (reads.length) {
			const next = reads.shift();
			return Promise.resolve(next ? [next] : []);
		}
		return Promise.resolve(stored ? [stored] : []);
	},
};

// `where()` is both awaited directly and chained into `returning()`, so it
// answers a real promise carrying that method rather than a hand-rolled
// thenable.
const updateResult = Object.assign(Promise.resolve(undefined), {
	returning: () => {
		if (swaps.shift() === false) return Promise.resolve([]);
		written.push(updates.at(-1) ?? {});
		return Promise.resolve([stored]);
	},
});

const updateChain = {
	set: (values: Record<string, unknown>) => {
		updates.push(values);
		return updateChain;
	},
	where: (condition: SQL) => {
		updateConditions.push(dialect.sqlToQuery(condition).params);
		return updateResult;
	},
};

stub(db, {
	select: () => selectChain,
	update: () => updateChain,
	delete: () => ({
		where: (condition: SQL) => {
			deletedClientParams = dialect.sqlToQuery(condition).params;
			return Promise.resolve();
		},
	}),
});

const ISSUER = "https://api.useautumn.com/api/auth";
stub(discovery, {
	discoverServer: () =>
		Promise.resolve({
			resource: "https://mcp.useautumn.com/mcp",
			issuer: ISSUER,
			metadata: {
				issuer: ISSUER,
				authorization_endpoint: `${ISSUER}/oauth2/authorize`,
				token_endpoint: `${ISSUER}/oauth2/token`,
				registration_endpoint: `${ISSUER}/oauth2/register`,
				...(metadataDocuments
					? { client_id_metadata_document_supported: true }
					: {}),
			},
		}),
});

stub(crypto, {
	decryptSecret: (value: string) => Promise.resolve(value),
	decryptOptional: (value: string | null) => Promise.resolve(value),
	encryptSecret: (value: string) => Promise.resolve(value),
	encryptOptional: (value: string | null) => Promise.resolve(value),
});

stub(analytics.posthog, {
	capture: (event: (typeof events)[number]) => {
		events.push(event);
	},
	flush: async () => {},
});

stub(refreshLock, {
	acquire: (connectionId: string) => {
		lockAttempts.push(connectionId);
		const answer = lockAnswers.shift();
		return Promise.resolve(answer === undefined ? () => {} : answer);
	},
});

const {
	ConnectorUnavailableError,
	ensureFreshConnection,
	NEEDS_REAUTH,
	renewRejectedConnection,
	UnrefreshableConnectionError,
} = await import("./refresh");
const { AmbiguousConnectionError, orgConnection, userConnection } =
	await import("./lookup");

const CONNECTOR = "linear";
const ENV = { LINEAR_CLIENT_ID: "id", LINEAR_CLIENT_SECRET: "secret" };
const original: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries(ENV)) {
	original[key] = process.env[key];
	process.env[key] = value;
}
afterAll(() => {
	for (const key of Object.keys(ENV)) {
		if (original[key] === undefined) delete process.env[key];
		else process.env[key] = original[key];
	}
});

const EXPIRED = new Date(Date.now() - 60_000);

function connection(overrides: Record<string, unknown> = {}) {
	return {
		id: "conn-1",
		connector: CONNECTOR,
		authMethod: "oauth2",
		accessToken: "old-access",
		refreshToken: "refresh",
		tokenExpiresAt: EXPIRED,
		oauthClientId: null,
		connectedByUserId: "user-1",
		organizationId: "org-1",
		createdAt: new Date(Date.now() - 20 * 24 * 3600_000),
		config: null,
		...overrides,
	} as never;
}

const realFetch = globalThis.fetch;
afterAll(() => {
	globalThis.fetch = realFetch;
});

beforeEach(() => {
	events = [];
	metadataDocuments = false;
	updates = [];
	deletedClientParams = [];
	swaps = [];
	written = [];
	updateConditions = [];
	limits = [];
	rows = [];
	reads = [];
	response = null;
	fetchError = null;
	tokenRequests = [];
	oauthClients = [];
	lockAnswers = [];
	lockAttempts = [];
	stored = connection();
	globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
		if (fetchError) throw fetchError;
		tokenRequests.push(new URLSearchParams(String(init?.body)));
		const current = response;
		if (!current) throw new Error("no token-endpoint response configured");
		const body =
			typeof current.body === "string"
				? current.body
				: JSON.stringify(current.body);
		return new Response(body, {
			status: current.status,
			headers: { "content-type": "application/json" },
		});
	}) as typeof fetch;
});

describe("a connection that cannot be refreshed", () => {
	test("is recorded as needing reauthorization, not only thrown", async () => {
		stored = connection({ refreshToken: null });

		await expect(
			ensureFreshConnection(connection({ refreshToken: null })),
		).rejects.toBeInstanceOf(UnrefreshableConnectionError);

		// Without this write the row still reads as connected everywhere.
		expect(updates).toHaveLength(1);
		expect(updates[0]).toMatchObject({ disconnectReason: NEEDS_REAUTH });
		expect(updates[0]?.disconnectedAt).toBeInstanceOf(Date);
	});

	test("a rejected refresh token is recorded the same way", async () => {
		response = { ok: false, status: 400, body: { error: "invalid_grant" } };

		await expect(
			ensureFreshConnection(connection(), { raceSettleMs: 0 }),
		).rejects.toBeInstanceOf(UnrefreshableConnectionError);
		expect(updates[0]).toMatchObject({ disconnectReason: NEEDS_REAUTH });
	});

	test("a provider's own dead-token code is recorded the same way", async () => {
		response = { ok: true, status: 200, body: { error: "bad_refresh_token" } };

		await expect(
			ensureFreshConnection(connection(), { raceSettleMs: 0 }),
		).rejects.toBeInstanceOf(UnrefreshableConnectionError);
		expect(updates[0]).toMatchObject({ disconnectReason: NEEDS_REAUTH });
	});
});

describe("a connection marked as needing reauthorization", () => {
	test("is reported with what the token endpoint answered", async () => {
		response = {
			ok: false,
			status: 400,
			body: { error: "invalid_grant", error_description: "Grant not found" },
		};

		await ensureFreshConnection(connection(), { raceSettleMs: 0 }).catch(
			() => {},
		);

		expect(events).toMatchObject([
			{
				event: "plugin_disconnected",
				distinctId: "user-1",
				properties: {
					connector: CONNECTOR,
					reason: NEEDS_REAUTH,
					cause: "refresh_refused",
					oauth_error: "invalid_grant",
					oauth_error_description: "Grant not found",
					token_endpoint_status: 400,
					token_valid: false,
					connection_age_days: 20,
					client_recorded: false,
				},
			},
		]);
	});

	test("is not reported when another process marked it first", async () => {
		response = { ok: false, status: 400, body: { error: "invalid_grant" } };
		swaps = [false];

		await ensureFreshConnection(connection(), { raceSettleMs: 0 }).catch(
			() => {},
		);

		expect(events).toHaveLength(0);
	});
});

describe("an access token the vendor refused before it expired", () => {
	const VALID = new Date(Date.now() + 3600_000);

	test("is replaced by a new one from the grant", async () => {
		reads = [connection({ tokenExpiresAt: VALID })];
		stored = connection({ accessToken: "new-access", tokenExpiresAt: VALID });
		response = { ok: true, status: 200, body: { access_token: "new-access" } };

		await expect(
			renewRejectedConnection(connection({ tokenExpiresAt: VALID })),
		).resolves.toBe(stored);
		expect(tokenRequests).toHaveLength(1);
		expect(events).toHaveLength(0);
	});

	test("marks the connection when the grant is refused too", async () => {
		stored = connection({ tokenExpiresAt: VALID });
		response = { ok: false, status: 400, body: { error: "invalid_grant" } };

		await expect(
			renewRejectedConnection(connection({ tokenExpiresAt: VALID }), {
				raceSettleMs: 0,
			}),
		).resolves.toBeNull();
		expect(updates[0]).toMatchObject({ disconnectReason: NEEDS_REAUTH });
		expect(events[0]?.properties).toMatchObject({
			cause: "refresh_refused",
			token_valid: true,
		});
	});

	test("has nothing to renew with when it holds no refresh token", async () => {
		await expect(
			renewRejectedConnection(
				connection({ refreshToken: null, tokenExpiresAt: VALID }),
			),
		).resolves.toBeNull();
		expect(tokenRequests).toHaveLength(0);
		expect(updates).toHaveLength(0);
	});
});

describe("a fixed client's refresh", () => {
	test("names no resource", async () => {
		response = { ok: true, status: 200, body: { access_token: "new-access" } };

		await ensureFreshConnection(connection());
		expect(tokenRequests[0]?.has("resource")).toBe(false);
	});
});

describe("a refresh another process already holds", () => {
	test("waits for the holder and adopts its tokens without redeeming", async () => {
		stored = connection({
			accessToken: "new-access",
			tokenExpiresAt: new Date(Date.now() + 3600_000),
		});
		let releases = 0;
		lockAnswers = [
			null,
			() => {
				releases++;
			},
		];

		await expect(
			ensureFreshConnection(connection(), { lockRetryMs: 1 }),
		).resolves.toBe(stored);
		expect(lockAttempts).toEqual(["conn-1", "conn-1"]);
		expect(tokenRequests).toHaveLength(0);
		expect(releases).toBe(1);
	});

	test("is unavailable, not redeemed twice, when the holder never finishes", async () => {
		lockAnswers = Array.from({ length: 100 }, () => null);

		await expect(
			ensureFreshConnection(connection(), { lockRetryMs: 0 }),
		).rejects.toBeInstanceOf(ConnectorUnavailableError);
		expect(tokenRequests).toHaveLength(0);
		expect(updates).toHaveLength(0);
	});
});

describe("a refresh lock that cannot be taken", () => {
	let releasedAfterWrites: number[] = [];
	const unavailable = () => ({
		unavailable: true as const,
		release: () => {
			releasedAfterWrites.push(written.length);
		},
	});

	beforeEach(() => {
		releasedAfterWrites = [];
	});

	test("fails a dynamic client's refresh at once, not redeemed unlocked", async () => {
		lockAnswers = [unavailable()];
		stored = connection({ connector: "autumn_mcp" });

		const failure = ensureFreshConnection(
			connection({ connector: "autumn_mcp" }),
			{ lockRetryMs: 1000 },
		);
		await expect(failure).rejects.toBeInstanceOf(ConnectorUnavailableError);
		await expect(failure).rejects.toThrow(
			"The autumn_mcp refresh lock is unavailable: try again shortly",
		);
		expect(lockAttempts).toEqual(["conn-1"]);
		expect(tokenRequests).toHaveLength(0);
		expect(updates).toHaveLength(0);
		expect(releasedAfterWrites).toEqual([0]);
	});

	test("adopts a dynamic client's row another process already refreshed", async () => {
		lockAnswers = [unavailable()];
		stored = connection({
			connector: "autumn_mcp",
			accessToken: "new-access",
			tokenExpiresAt: new Date(Date.now() + 3600_000),
		});

		await expect(
			ensureFreshConnection(connection({ connector: "autumn_mcp" })),
		).resolves.toBe(stored);
		expect(tokenRequests).toHaveLength(0);
	});

	test("runs a static client's refresh unlocked and releases after its write", async () => {
		lockAnswers = [unavailable()];
		response = {
			ok: true,
			status: 200,
			body: { access_token: "new-access", expires_in: 3600 },
		};

		await ensureFreshConnection(connection(), { lockRetryMs: 1000 });
		expect(lockAttempts).toEqual(["conn-1"]);
		expect(tokenRequests).toHaveLength(1);
		expect(written).toEqual([
			expect.objectContaining({ accessToken: "new-access" }),
		]);
		expect(releasedAfterWrites).toEqual([1]);
	});
});

describe("two processes refreshing a rotating refresh token at once", () => {
	test("the loser adopts the winner's tokens instead of disconnecting", async () => {
		const winner = connection({
			accessToken: "new-access",
			refreshToken: "rotated",
			tokenExpiresAt: new Date(Date.now() + 3600_000),
		});
		reads = [connection(), winner];
		response = { ok: false, status: 400, body: { error: "invalid_grant" } };

		await expect(
			ensureFreshConnection(connection(), { raceSettleMs: 0 }),
		).resolves.toBe(winner);
		expect(updates).toHaveLength(0);
	});

	test("the loser waits for a winner that has not written yet", async () => {
		const winner = connection({ accessToken: "new-access" });
		reads = [connection(), connection(), winner];
		response = { ok: false, status: 400, body: { error: "invalid_grant" } };

		await expect(
			ensureFreshConnection(connection(), { raceSettleMs: 1 }),
		).resolves.toBe(winner);
		expect(updates).toHaveLength(0);
	});

	test("the winner's write clears a mark the loser made first", async () => {
		response = {
			ok: true,
			status: 200,
			body: { access_token: "new-access", expires_in: 3600 },
		};

		await ensureFreshConnection(connection());
		expect(updates[0]).toMatchObject({
			accessToken: "new-access",
			disconnectedAt: null,
			disconnectReason: null,
		});
	});
});

describe("a refresh race the server let both sides win", () => {
	let grant: { current: string; previous: string | null };
	let issued = 0;

	beforeEach(() => {
		issued = 0;
		globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
			const sent = new URLSearchParams(String(init?.body));
			tokenRequests.push(sent);
			const token = sent.get("refresh_token");
			if (token !== grant.current && token !== grant.previous)
				return Response.json({ error: "invalid_grant" }, { status: 400 });
			issued += 1;
			grant = { previous: token, current: `rotated-${issued}` };
			return Response.json({
				access_token: `access-${issued}`,
				refresh_token: grant.current,
				expires_in: 28800,
			});
		}) as typeof fetch;
	});

	const winnerRow = (refreshToken: string) =>
		connection({
			accessToken: "winner-access",
			refreshToken,
			tokenExpiresAt: new Date(Date.now() + 28_800_000),
		});

	test("keeps our tokens when the winner stored the one the server superseded", async () => {
		grant = { previous: "refresh", current: "winner" };
		reads = [connection(), winnerRow("winner")];
		swaps = [false];

		await ensureFreshConnection(connection());
		expect(grant.current).toBe("rotated-1");
		expect(written).toEqual([
			expect.objectContaining({ refreshToken: "rotated-1" }),
		]);
	});

	test("logs the check that finds ours live apart from a refused refresh", async () => {
		grant = { previous: "refresh", current: "winner" };
		reads = [connection(), winnerRow("winner")];
		swaps = [false];
		const warn = spyOn(console, "warn").mockImplementation(() => {});

		try {
			await ensureFreshConnection(connection());
			expect(warn.mock.calls.map(([message]) => message)).toEqual([
				`[connectors/${CONNECTOR}] reconcile check refused`,
			]);
		} finally {
			warn.mockRestore();
		}
	});

	test("checks again when a third process stores before our reconciliation", async () => {
		grant = { previous: "refresh", current: "b" };
		reads = [connection(), winnerRow("a"), winnerRow("b")];
		swaps = [false, false];

		await ensureFreshConnection(connection());
		expect(grant.current).toBe("rotated-1");
		expect(written).toEqual([
			expect.objectContaining({ refreshToken: "rotated-1" }),
		]);
	});

	test("carries a reconciliation's tokens forward when its store loses", async () => {
		grant = { previous: "refresh", current: "rotated-0" };
		const redeemOursFirst = globalThis.fetch;
		let first = true;
		globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
			const response = await redeemOursFirst(input, init);
			if (first) {
				first = false;
				grant = { previous: "a", current: "d" };
			}
			return response;
		}) as typeof fetch;
		reads = [connection(), winnerRow("a"), winnerRow("d")];
		swaps = [false, false];

		await ensureFreshConnection(connection());
		expect(grant.current).toBe("rotated-2");
		expect(written).toEqual([
			expect.objectContaining({ refreshToken: "rotated-2" }),
		]);
	});

	test("rotates the winner's token when it is the live one", async () => {
		grant = { previous: "refresh", current: "rotated-0" };
		const redeemOursFirst = globalThis.fetch;
		let first = true;
		globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
			const response = await redeemOursFirst(input, init);
			if (first) {
				first = false;
				grant = { previous: "refresh", current: "winner" };
			}
			return response;
		}) as typeof fetch;
		reads = [connection(), winnerRow("winner")];
		swaps = [false];

		await ensureFreshConnection(connection());
		expect(grant.previous).toBe("winner");
		expect(written).toEqual([
			expect.objectContaining({ refreshToken: grant.current }),
		]);
	});
});

describe("a refresh that a reconnect overtakes, for an identity that cannot tell accounts apart", () => {
	const tavily = (overrides: Record<string, unknown> = {}) =>
		connection({
			connector: "tavily_mcp",
			oauthClientId: "tavily-client",
			...overrides,
		});

	beforeEach(() => {
		oauthClients = [
			{
				issuer: ISSUER,
				redirectUri: redirectUriFor("tavily_mcp"),
				clientId: "tavily-client",
				clientSecret: null,
				clientSecretExpiresAt: null,
				tokenEndpointAuthMethod: "none",
				scopes: ["openid", "offline_access"],
			},
		];
	});

	test("writes only over the access token it read, even with no expiry to compare", async () => {
		stored = tavily({ tokenExpiresAt: null });
		response = {
			status: 200,
			ok: true,
			body: { access_token: "refreshed", refresh_token: "next" },
		};

		await renewRejectedConnection(tavily({ tokenExpiresAt: null }));
		expect(written).toEqual([
			expect.objectContaining({ accessToken: "refreshed" }),
		]);
		expect(updateConditions.at(-1)).toContain("old-access");
	});

	test("keeps the reconnect's grant when its refresh token is refused, not the old grant's tokens", async () => {
		globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
			const sent = new URLSearchParams(String(init?.body));
			tokenRequests.push(sent);
			if (sent.get("refresh_token") !== "refresh")
				return Response.json({ error: "invalid_grant" }, { status: 400 });
			return Response.json({
				access_token: "old-grant-access",
				refresh_token: "old-grant-refresh",
				expires_in: 28800,
			});
		}) as typeof fetch;
		const reconnected = tavily({
			accessToken: "new-grant-access",
			refreshToken: "new-grant",
			tokenExpiresAt: new Date(Date.now() + 28_800_000),
		});
		reads = [tavily(), reconnected];
		swaps = [false];

		expect(await ensureFreshConnection(tavily())).toBe(reconnected);
		expect(tokenRequests.map((sent) => sent.get("refresh_token"))).toEqual([
			"refresh",
			"new-grant",
		]);
		expect(written).toEqual([]);
	});
});

describe("a reconnect made with another client during our refresh", () => {
	const autumn = (overrides: Record<string, unknown> = {}) =>
		connection({ connector: "autumn_mcp", ...overrides });
	const issuedTo: Record<string, string> = {
		"old-refresh": "scoped-client",
		"winner-refresh": "legacy-client",
	};

	beforeEach(() => {
		globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
			const sent = new URLSearchParams(String(init?.body));
			tokenRequests.push(sent);
			if (issuedTo[sent.get("refresh_token") ?? ""] !== sent.get("client_id"))
				return Response.json({ error: "invalid_grant" }, { status: 400 });
			return Response.json({
				access_token: "our-new-access",
				refresh_token: "our-new-refresh",
				expires_in: 3600,
			});
		}) as typeof fetch;
		oauthClients = ["legacy-client", "scoped-client"].map((clientId) => ({
			issuer: ISSUER,
			redirectUri: redirectUriFor("autumn_mcp"),
			clientId,
			clientSecret: `${clientId}-secret`,
			clientSecretExpiresAt: null,
			tokenEndpointAuthMethod: "client_secret_post",
			scopes: null,
		}));
	});

	test("keeps the reconnect's grant", async () => {
		const ours = autumn({
			oauthClientId: "scoped-client",
			refreshToken: "old-refresh",
		});
		const winner = autumn({
			oauthClientId: "legacy-client",
			accessToken: "winner-access",
			refreshToken: "winner-refresh",
			tokenExpiresAt: new Date(Date.now() + 3600_000),
		});
		stored = ours;
		reads = [ours, winner];
		swaps = [false];

		expect(await ensureFreshConnection(ours)).toBe(winner);
		expect(written).toEqual([]);
		expect(
			tokenRequests.filter(
				(sent) => sent.get("refresh_token") === "winner-refresh",
			),
		).toEqual([]);
	});
});

describe("a token endpoint that is merely down", () => {
	test("does not disconnect the connection", async () => {
		response = { ok: false, status: 503, body: {} };

		await expect(ensureFreshConnection(connection())).rejects.toBeInstanceOf(
			ConnectorUnavailableError,
		);
		// Someone else's outage must not cost the user their connection.
		expect(updates).toHaveLength(0);
	});

	test("a rate limit keeps the connection", async () => {
		response = {
			ok: false,
			status: 429,
			body: { error: "temporarily_unavailable" },
		};

		await expect(ensureFreshConnection(connection())).rejects.toBeInstanceOf(
			ConnectorUnavailableError,
		);
		expect(updates).toHaveLength(0);
	});

	test("a JSON body that is not an object is unavailable", async () => {
		response = { ok: false, status: 400, body: '"Bad Request"' };

		await expect(ensureFreshConnection(connection())).rejects.toBeInstanceOf(
			ConnectorUnavailableError,
		);
		expect(updates).toHaveLength(0);
	});

	test("a gateway error page is unavailable, not a parse failure", async () => {
		response = { ok: false, status: 403, body: "<html>Forbidden</html>" };

		await expect(ensureFreshConnection(connection())).rejects.toBeInstanceOf(
			ConnectorUnavailableError,
		);
		expect(updates).toHaveLength(0);
	});

	test("an unreachable endpoint is unavailable, not unrefreshable", async () => {
		fetchError = new Error("ECONNREFUSED");

		const error = await ensureFreshConnection(connection()).catch((e) => e);
		expect(error).toBeInstanceOf(ConnectorUnavailableError);
		expect(updates).toHaveLength(0);
	});
});

describe("a connection that is still valid", () => {
	test("is returned without calling the token endpoint", async () => {
		const fresh = connection({
			tokenExpiresAt: new Date(Date.now() + 3600_000),
		});
		await expect(ensureFreshConnection(fresh)).resolves.toBe(fresh);
		expect(updates).toHaveLength(0);
	});
});

describe("one account, or an error", () => {
	test("a single match resolves", async () => {
		rows = [{ id: "conn-1" }];
		await expect(
			userConnection("org", "linear", "user"),
		).resolves.toMatchObject({ id: "conn-1" });
	});

	test("two live rows throw rather than resolving to the newest", async () => {
		rows = [{ id: "conn-newer" }, { id: "conn-older" }];
		const error = await userConnection("org", "linear", "user").catch((e) => e);
		expect(error).toBeInstanceOf(AmbiguousConnectionError);
		expect(error.connector).toBe("linear");
		expect(error.connectionIds).toEqual(["conn-newer", "conn-older"]);
	});

	test("the org lookup is ambiguous on the same terms", async () => {
		rows = [{ id: "a" }, { id: "b" }];
		await expect(orgConnection("org", "slack")).rejects.toBeInstanceOf(
			AmbiguousConnectionError,
		);
	});

	test("a second row is read, so a second row can be seen at all", async () => {
		rows = [{ id: "conn-1" }];
		await userConnection("org", "linear", "user");
		expect(limits).toEqual([2]);
	});
});

describe("a dynamic client's connection", () => {
	const autumn = (overrides: Record<string, unknown> = {}) =>
		connection({ connector: "autumn_mcp", ...overrides });
	const oauthClient = (clientId: string, scopes: string[] | null) => ({
		issuer: ISSUER,
		redirectUri: redirectUriFor("autumn_mcp"),
		clientId,
		clientSecret: `${clientId}-secret`,
		clientSecretExpiresAt: null,
		tokenEndpointAuthMethod: "client_secret_post",
		scopes,
	});

	beforeEach(() => {
		response = {
			ok: true,
			status: 200,
			body: { access_token: "new-access", expires_in: 3600 },
		};
		oauthClients = [
			oauthClient("legacy-client", null),
			oauthClient("scoped-client", ["offline_access", "rewards:read"]),
		];
	});

	test("refreshes as the client its grant was issued to", async () => {
		stored = autumn({ oauthClientId: "scoped-client" });

		await ensureFreshConnection(autumn({ oauthClientId: "scoped-client" }));
		expect(tokenRequests[0]?.get("client_id")).toBe("scoped-client");
		expect(tokenRequests[0]?.get("client_secret")).toBe("scoped-client-secret");
	});

	test("keeps its account label when the refresh rotates the token and returns no id_token", async () => {
		const miro = connection({
			connector: "miro_mcp",
			oauthClientId: "miro-client",
			externalAccountLabel: "one@example.com",
		});
		stored = miro;
		oauthClients = [
			{
				...oauthClient("miro-client", null),
				redirectUri: redirectUriFor("miro_mcp"),
			},
		];
		response = {
			ok: true,
			status: 200,
			body: {
				access_token: "new-access",
				refresh_token: "rotated-refresh",
				token_type: "bearer",
				expires_in: 3599,
				scope: "boards:read boards:write openid email",
			},
		};

		await ensureFreshConnection(miro);

		expect(written).toHaveLength(1);
		expect(written[0]).toMatchObject({
			accessToken: "new-access",
			refreshToken: "rotated-refresh",
		});
		expect(written[0]).not.toHaveProperty("externalAccountLabel");
		expect(written[0]).not.toHaveProperty("externalUserLabel");
	});

	test("refreshes for the resource its grant was issued for", async () => {
		stored = autumn({ oauthClientId: "scoped-client" });

		await ensureFreshConnection(autumn({ oauthClientId: "scoped-client" }));
		expect(tokenRequests[0]?.get("resource")).toBe(
			"https://mcp.useautumn.com/mcp",
		);
	});

	test("from before client ids were recorded refreshes as the oldest client", async () => {
		stored = autumn({ oauthClientId: null });

		await ensureFreshConnection(autumn({ oauthClientId: null }));
		expect(tokenRequests[0]?.get("client_id")).toBe("legacy-client");
	});

	test.each([
		["https://api.paradev.com", "https://api.superset.sh", "legacy-client"],
		["https://api.superset.sh", "https://api.paradev.com", "legacy-client"],
		["https://api.paradev.com", "https://api.superset.sh", null],
		["https://api.superset.sh", "https://api.paradev.com", null],
	] as const)("refreshes from %s using the original registration on %s (client %s)", async (browserUrl, registrationUrl, issuedTo) => {
		const previousBrowserUrl = process.env.BROWSER_API_URL;
		process.env.BROWSER_API_URL = browserUrl;
		try {
			const original = {
				...oauthClient("legacy-client", null),
				redirectUri: `${registrationUrl}/api/connectors/callback/autumn_mcp`,
			};
			oauthClients = [
				{
					...original,
					issuer: "https://other-issuer.test",
					clientSecret: "wrong-issuer",
				},
				{
					...original,
					redirectUri: `${registrationUrl}/api/connectors/callback/another_connector`,
					clientSecret: "wrong-connector",
				},
				original,
			];
			stored = autumn({ oauthClientId: issuedTo });
			await ensureFreshConnection(autumn({ oauthClientId: issuedTo }));
			expect(tokenRequests[0]?.get("client_id")).toBe("legacy-client");
			expect(tokenRequests[0]?.get("client_secret")).toBe(
				"legacy-client-secret",
			);
			expect(
				updates.some((update) => update.disconnectReason === NEEDS_REAUTH),
			).toBe(false);

			updates = [];
			response = { ok: false, status: 400, body: { error: "invalid_client" } };
			await expect(
				ensureFreshConnection(autumn({ oauthClientId: issuedTo }), {
					raceSettleMs: 0,
				}),
			).rejects.toBeInstanceOf(UnrefreshableConnectionError);
			expect(deletedClientParams).toContain(ISSUER);
			expect(deletedClientParams).toContain(original.redirectUri);
			expect(deletedClientParams).toContain("legacy-client");
			expect(deletedClientParams).not.toContain("https://other-issuer.test");
			expect(deletedClientParams).not.toContain(
				`${registrationUrl}/api/connectors/callback/another_connector`,
			);
		} finally {
			if (previousBrowserUrl === undefined) delete process.env.BROWSER_API_URL;
			else process.env.BROWSER_API_URL = previousBrowserUrl;
		}
	});

	test("from before client ids were recorded keeps its superset.sh metadata document on paradev.com", async () => {
		const previousBrowserUrl = process.env.BROWSER_API_URL;
		process.env.BROWSER_API_URL = "https://api.paradev.com";
		metadataDocuments = true;
		const issuedTo =
			"https://api.superset.sh/api/connectors/autumn_mcp/client-metadata";
		try {
			stored = autumn({ oauthClientId: null });

			await ensureFreshConnection(autumn({ oauthClientId: null }));
			expect(tokenRequests[0]?.get("client_id")).toBe(issuedTo);
			expect(updates[0]).toMatchObject({ oauthClientId: issuedTo });
		} finally {
			if (previousBrowserUrl === undefined) delete process.env.BROWSER_API_URL;
			else process.env.BROWSER_API_URL = previousBrowserUrl;
		}
	});

	test("from before client ids were recorded falls back to the oldest client when its metadata document is refused", async () => {
		const previousBrowserUrl = process.env.BROWSER_API_URL;
		process.env.BROWSER_API_URL = "https://api.superset.sh";
		metadataDocuments = true;
		globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
			const sent = new URLSearchParams(String(init?.body));
			tokenRequests.push(sent);
			return sent.get("client_id") === "legacy-client"
				? Response.json({ access_token: "new-access", expires_in: 3600 })
				: Response.json({ error: "invalid_grant" }, { status: 400 });
		}) as typeof fetch;
		try {
			stored = autumn({ oauthClientId: null });

			await ensureFreshConnection(autumn({ oauthClientId: null }), {
				raceSettleMs: 0,
			});
			expect(tokenRequests.map((sent) => sent.get("client_id"))).toEqual([
				"https://api.superset.sh/api/connectors/autumn_mcp/client-metadata",
				"legacy-client",
			]);
			expect(updates).toHaveLength(1);
			expect(updates[0]).toMatchObject({
				accessToken: "new-access",
				oauthClientId: "legacy-client",
			});
			expect(events).toHaveLength(0);
		} finally {
			if (previousBrowserUrl === undefined) delete process.env.BROWSER_API_URL;
			else process.env.BROWSER_API_URL = previousBrowserUrl;
		}
	});

	test("from before client ids were recorded keeps the oldest client when both are refused", async () => {
		const previousBrowserUrl = process.env.BROWSER_API_URL;
		process.env.BROWSER_API_URL = "https://api.superset.sh";
		metadataDocuments = true;
		globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
			const sent = new URLSearchParams(String(init?.body));
			tokenRequests.push(sent);
			const error =
				sent.get("client_id") === "legacy-client"
					? "invalid_client"
					: "invalid_grant";
			return Response.json({ error }, { status: 400 });
		}) as typeof fetch;
		try {
			stored = autumn({ oauthClientId: null });

			await expect(
				ensureFreshConnection(autumn({ oauthClientId: null }), {
					raceSettleMs: 0,
				}),
			).rejects.toBeInstanceOf(UnrefreshableConnectionError);
			expect(tokenRequests).toHaveLength(2);
			expect(deletedClientParams).toEqual([]);
			expect(events).toMatchObject([
				{
					properties: {
						cause: "refresh_refused",
						oauth_error: "invalid_grant",
					},
				},
			]);
		} finally {
			if (previousBrowserUrl === undefined) delete process.env.BROWSER_API_URL;
			else process.env.BROWSER_API_URL = previousBrowserUrl;
		}
	});

	test("whose client was forgotten needs reauthorization", async () => {
		stored = autumn({ oauthClientId: "deleted-client" });

		await expect(
			ensureFreshConnection(autumn({ oauthClientId: "deleted-client" })),
		).rejects.toBeInstanceOf(UnrefreshableConnectionError);
		expect(tokenRequests).toHaveLength(0);
		expect(updates[0]).toMatchObject({ disconnectReason: NEEDS_REAUTH });
	});
});
