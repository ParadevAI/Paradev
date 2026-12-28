import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import {
	acceptedAudiences,
	tokenIssuer,
	verifyJWT,
	verifyUserBearer,
	WorkerAccessUnavailable,
} from "./verify-jwt";

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
let allowed = "";
const server = Bun.serve({
	port: 0,
	fetch: (req) => {
		if (new URL(req.url).pathname === "/api/auth/jwks")
			return Response.json({ keys: [jwk] });
		if (
			new URL(req.url).pathname === "/api/auth/validate-bearer" &&
			req.method === "POST" &&
			req.headers.get("authorization") === `Bearer ${allowed}`
		)
			return new Response(null, { status: 204 });
		return new Response(null, { status: 401 });
	},
});
afterAll(() => server.stop(true));
const authUrl = server.url.origin;

function sign(
	claims: Record<string, unknown>,
	audience = authUrl,
	issuer = authUrl,
) {
	return new SignJWT(claims)
		.setProtectedHeader({ alg: "RS256", kid: "k1" })
		.setIssuer(issuer)
		.setAudience(audience)
		.setExpirationTime("1h")
		.sign(privateKey);
}

describe("verifyUserBearer", () => {
	test("accepts a token addressed to any listed audience", async () => {
		const token = await sign({ sub: "user-1" }, "https://admin.example/mcp");
		const payload = await verifyUserBearer(token, authUrl, [
			authUrl,
			"https://admin.example/mcp",
		]);
		expect(payload?.sub).toBe("user-1");
	});

	test("rejects a token addressed to another audience", async () => {
		const token = await sign({ sub: "user-1" }, "https://other.example/mcp");
		expect(await verifyUserBearer(token, authUrl, [authUrl])).toBeNull();
	});

	test("logs a failure with the key id and issuer, never the token", async () => {
		const warn = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const token = await new SignJWT({ sub: "user-1", name: "Private Name" })
				.setProtectedHeader({ alg: "RS256", kid: "rotated" })
				.setIssuer(authUrl)
				.setAudience(authUrl)
				.setExpirationTime("1h")
				.sign(privateKey);
			expect(await verifyUserBearer(token, authUrl, [authUrl])).toBeNull();
			expect(await verifyUserBearer("garbage", authUrl, [authUrl])).toBeNull();
			const [keyMiss, garbage] = warn.mock.calls.map((call) => call[0]);
			expect(keyMiss).toMatchObject({
				event: "jwt.verification_failed",
				kid: "rotated",
				iss: authUrl,
			});
			expect(garbage).toMatchObject({ kid: null, iss: null });
			const text = JSON.stringify(warn.mock.calls);
			expect(text).not.toContain(token);
			expect(text).not.toContain("Private Name");
		} finally {
			warn.mockRestore();
		}
	});

	test("rejects a token without a subject", async () => {
		expect(
			await verifyUserBearer(await sign({}), authUrl, [authUrl]),
		).toBeNull();
	});
});

describe("verifyJWT", () => {
	test("a key outage is retryable while invalid tokens stay denied", async () => {
		const offline = Bun.serve({
			port: 0,
			fetch: () => new Response(null, { status: 503 }),
		});
		try {
			const url = offline.url.origin;
			const token = await sign({ sub: "user-1" }, url, url);
			await expect(verifyJWT(token, url)).rejects.toBeInstanceOf(
				WorkerAccessUnavailable,
			);
			expect(await verifyJWT("garbage", url)).toBeNull();
			expect(await verifyUserBearer(token, url, [url])).toBeNull();
		} finally {
			offline.stop(true);
		}
	});

	test("reads the claims a Worker acts on", async () => {
		const token = await sign({ sub: "user-1", organizationIds: ["org-1"] });
		allowed = token;
		expect(await verifyJWT(token, authUrl)).toMatchObject({
			sub: "user-1",
			organizationIds: ["org-1"],
			teamIds: [],
		});
	});

	test("refuses a signed Worker token when the API revokes access", async () => {
		const token = await sign({ sub: "revoked", organizationIds: ["org-1"] });
		expect(await verifyJWT(token, authUrl)).toBeNull();
	});

	test("refuses a token that names no organizations", async () => {
		expect(await verifyJWT(await sign({ sub: "user-1" }), authUrl)).toBeNull();
	});
});

describe("on the production API", () => {
	const apiUrl = "https://api.superset.sh";
	let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
	beforeAll(() => {
		fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () =>
			Response.json({ keys: [jwk] })) as unknown as typeof fetch);
	});
	afterAll(() => fetchSpy.mockRestore());

	const verify = (audience: string, issuer = apiUrl) =>
		sign({ sub: "user-1" }, audience, issuer).then((token) =>
			verifyUserBearer(token, apiUrl, acceptedAudiences(apiUrl)),
		);

	test("accepts the twin audience", async () => {
		expect(await verify("https://api.paradev.com/mcp")).not.toBeNull();
	});

	test("rejects a foreign audience", async () => {
		expect(await verify("https://evil.example/mcp")).toBeNull();
	});

	test("accepts the twin issuer", async () => {
		expect(
			await verify(`${apiUrl}/mcp`, "https://api.paradev.com"),
		).not.toBeNull();
	});

	test("rejects a stage or foreign issuer", async () => {
		expect(
			await verify(`${apiUrl}/mcp`, "https://api.stage.paradev.com"),
		).toBeNull();
		expect(await verify(`${apiUrl}/mcp`, "https://evil.example")).toBeNull();
	});
});

test("only a browser host every verifier accepts becomes the issuer", () => {
	const apiUrl = "https://api.superset.sh";
	expect(tokenIssuer(apiUrl, "https://api.paradev.com")).toBe(
		"https://api.paradev.com",
	);
	expect(tokenIssuer(apiUrl, "https://api.stage.paradev.com")).toBe(apiUrl);
	expect(tokenIssuer(apiUrl, apiUrl)).toBe(apiUrl);
});
