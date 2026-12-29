import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { CONNECTOR_SLUGS, getConnector } from "@superset/shared/connectors";
import { generateCodeChallenge } from "better-auth/oauth2";
import {
	assertRespondingIssuer,
	authorizeUrl,
	connectorMethod,
	IssuerMismatchError,
	MissingConnectorEnvError,
	probeIdentity,
	type ResolvedEndpoints,
	requireConnector,
	resolveConnectorTemplate,
	UnknownConnectorError,
} from "./index";

const ENV = {
	SLACK_CLIENT_ID: "sc",
	SLACK_CLIENT_SECRET: "ss",
	GOOGLE_CONNECTIONS_CLIENT_ID: "gc",
	GOOGLE_CONNECTIONS_CLIENT_SECRET: "gs",
	SENTRY_CLIENT_ID: "xc",
	SENTRY_CLIENT_SECRET: "xs",
	SENTRY_APP_SLUG: "superset-app",
};

const original: Record<string, string | undefined> = {};

beforeEach(() => {
	for (const [key, value] of Object.entries(ENV)) {
		original[key] = process.env[key];
		process.env[key] = value;
	}
});

afterEach(() => {
	for (const key of Object.keys(ENV)) {
		if (original[key] === undefined) delete process.env[key];
		else process.env[key] = original[key];
	}
});

const authorize = async (slug: string) =>
	new URL(
		(
			await authorizeUrl(slug, connectorMethod(requireConnector(slug)), {
				redirectUri: "https://api.test/cb",
				state: "st",
			})
		).url,
	);

describe("authorizeUrl", () => {
	test("slack asks for bot and user scopes in one authorize", async () => {
		const params = (await authorize("slack")).searchParams;
		expect(params.get("user_scope")).toContain("search:read");
		expect(params.get("scope")).toContain("app_mentions:read");
		expect(params.get("scope")).not.toContain("search:read");
	});

	test("google joins scopes with a space and keeps authorization_params", async () => {
		const params = (await authorize("google")).searchParams;
		expect(params.get("scope")).toContain("openid email");
		expect(params.get("access_type")).toBe("offline");
		expect(params.get("include_granted_scopes")).toBe("true");
	});

	test("app_install resolves the env template and sends no client_id", async () => {
		const url = await authorize("sentry");
		expect(url.pathname).toBe("/sentry-apps/superset-app/external-install/");
		expect(url.searchParams.get("client_id")).toBeNull();
	});

	test("a missing client secret is named, not swallowed", async () => {
		delete process.env.SLACK_CLIENT_SECRET;
		expect(authorize("slack")).rejects.toThrow(MissingConnectorEnvError);
	});

	test("a static client sends no PKCE challenge", async () => {
		const params = (await authorize("google")).searchParams;
		expect(params.get("code_challenge")).toBeNull();
	});

	test("pkce puts an S256 challenge on the URL and returns the verifier", async () => {
		const method = {
			...connectorMethod(requireConnector("google")),
			pkce: true,
		} as never;
		const target = await authorizeUrl("google", method, {
			redirectUri: "https://api.test/cb",
			state: "st",
		});
		const params = new URL(target.url).searchParams;
		expect(target.codeVerifier).toBeTruthy();
		expect(params.get("code_challenge_method")).toBe("S256");
		expect(params.get("code_challenge")).toBe(
			await generateCodeChallenge(target.codeVerifier as string),
		);
	});
});

describe("requireConnector", () => {
	test("an unknown slug names itself", () => {
		expect(() => requireConnector("dropbox")).toThrow(UnknownConnectorError);
	});
});

describe("resolveConnectorTemplate", () => {
	test("leaves an unresolvable placeholder alone", () => {
		expect(resolveConnectorTemplate(`a/$\{params.missing}/b`, {})).toBe(
			`a/$\{params.missing}/b`,
		);
	});
});

describe("probeIdentity", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	const respond = (
		payload: unknown,
		init: { status?: number; body?: string; contentType?: string } = {},
	) => {
		const calls: { url: string; method: string; auth: string | null }[] = [];
		globalThis.fetch = (async (url: string, request: RequestInit) => {
			calls.push({
				url,
				method: request.method ?? "GET",
				auth: new Headers(request.headers).get("Authorization"),
			});
			return new Response(init.body ?? JSON.stringify(payload), {
				status: init.status ?? 200,
				headers: { "Content-Type": init.contentType ?? "application/json" },
			});
		}) as unknown as typeof fetch;
		return calls;
	};

	test("splits slack into workspace and person", async () => {
		respond({
			team_id: "T123",
			team: "Tegon",
			user_id: "U9",
			user: "harshith",
		});
		const identity = await probeIdentity(
			"slack",
			connectorMethod(requireConnector("slack")),
			"xoxp-test",
		);
		expect(identity.account).toEqual({ id: "T123", label: "Tegon" });
		expect(identity.user).toEqual({ id: "U9", label: "harshith" });
	});

	test("an org-scoped connector yields no user", async () => {
		respond({ organization: { slug: "tegon", name: "Tegon" } });
		const identity = await probeIdentity(
			"sentry",
			connectorMethod(requireConnector("sentry")),
			"sen-test",
		);
		expect(identity.account.id).toBe("tegon");
		expect(identity.user).toBeNull();
	});

	test("a url-less probe reads the token response and sends nothing", async () => {
		globalThis.fetch = (() => {
			throw new Error("probeIdentity made a request it did not need");
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"notion_mcp",
			connectorMethod(requireConnector("notion_mcp")),
			"ntn-test",
			undefined,
			{
				workspace_id: "ws-1",
				workspace_name: "Superset",
				user_id: "u-9",
			},
		);

		expect(identity.account).toEqual({ id: "ws-1", label: "Superset" });
		expect(identity.user).toEqual({ id: "u-9", label: null });
	});

	test("sentry_mcp asks the MCP server who the token belongs to", async () => {
		const calls: {
			method?: string;
			httpMethod: string;
			protocolHeader: string | null;
			params?: { name?: string };
		}[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const headers = new Headers(init.headers);
			const body = init.body
				? (JSON.parse(String(init.body)) as { id?: number; method?: string })
				: {};
			calls.push({
				method: body.method,
				httpMethod: init.method ?? "GET",
				protocolHeader: headers.get("MCP-Protocol-Version"),
				params: (body as { params?: { name?: string } }).params,
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? {
							structuredContent: {
								user: { id: "42", name: "Harshith", email: "h@tegon.ai" },
							},
						}
					: {
							protocolVersion: "2025-06-18",
							serverInfo: { name: "Sentry MCP" },
						};
			const payload = JSON.stringify(
				{ jsonrpc: "2.0", id: body.id, result },
				null,
				1,
			);
			const dataLines = payload
				.split("\n")
				.map((line) => `data: ${line}`)
				.join("\n");
			const serverRequest = `event: message\ndata: ${JSON.stringify({
				jsonrpc: "2.0",
				id: String(body.id),
				method: "roots/list",
			})}`;
			return new Response(
				`${serverRequest}\n\nevent: message\n${dataLines}\n\n: keep-alive\n\n`,
				{
					status: 200,
					headers: {
						"Content-Type": "text/event-stream",
						"mcp-session-id": "sess-1",
					},
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"sentry_mcp",
			connectorMethod(requireConnector("sentry_mcp")),
			"mcp-test",
		);

		expect(calls.map((c) => c.method ?? `[${c.httpMethod}]`)).toEqual([
			"initialize",
			"notifications/initialized",
			"tools/call",
			"[DELETE]",
		]);
		expect(calls[2]?.params?.name).toBe("whoami");
		expect(calls[1]?.protocolHeader).toBe("2025-06-18");
		expect(calls[2]?.protocolHeader).toBe("2025-06-18");
		expect(identity.account).toEqual({ id: "42", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "42", label: "Harshith" });
	});

	test("gitlab_mcp asks GitLab's MCP server for the authenticated user", async () => {
		const calls: { method?: string; params?: unknown }[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: unknown;
					})
				: {};
			calls.push({ method: body.method, params: body.params });
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const user = {
				id: 1234567,
				username: "harshith",
				name: "Harshith",
				state: "active",
				web_url: "https://gitlab.com/harshith",
			};
			const result =
				body.method === "tools/call"
					? {
							content: [{ type: "text", text: JSON.stringify(user) }],
							structuredContent: user,
							isError: false,
						}
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"gitlab_mcp",
			connectorMethod(requireConnector("gitlab_mcp")),
			"gitlab-test",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			params: { name: "get_user", arguments: { me: true } },
		});
		expect(identity.account).toEqual({ id: "1234567", label: "harshith" });
		expect(identity.user).toEqual({ id: "1234567", label: "Harshith" });
	});

	test("stripe reads the account behind the token as text content", async () => {
		const account = {
			accounts: [
				{ stripe_context: "acct_1Example", livemode: true, name: "Tegon" },
			],
		};
		const calls: { method?: string; name?: string }[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			calls.push({ method: body.method, name: body.params?.name });
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? { content: [{ type: "text", text: JSON.stringify(account) }] }
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"stripe",
			connectorMethod(requireConnector("stripe")),
			"stripe-test",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "list_available_accounts_or_orgs",
		});
		expect(identity.account).toEqual({ id: "acct_1Example", label: "Tegon" });
		expect(identity.user).toEqual({ id: "acct_1Example", label: "Tegon" });
	});

	test("neon_mcp reads the first organization from the data list", async () => {
		const organizations = { data: [{ id: "org-cold-bar", name: "Tegon" }] };
		const calls: { method?: string; name?: string }[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			calls.push({ method: body.method, name: body.params?.name });
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? {
							content: [{ type: "text", text: JSON.stringify(organizations) }],
						}
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"neon_mcp",
			connectorMethod(requireConnector("neon_mcp")),
			"neon-test",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "list_organizations",
		});
		expect(identity.account).toEqual({ id: "org-cold-bar", label: "Tegon" });
		expect(identity.user).toEqual({ id: "org-cold-bar", label: "Tegon" });
	});

	const fakeJwt = (claims: Record<string, unknown>) =>
		[{ alg: "RS256", typ: "JWT" }, claims]
			.map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
			.concat("signature")
			.join(".");

	const respondMcp = (organizations: unknown, form: "text" | "structured") => {
		const calls: { method?: string; name?: string; auth: string | null }[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			expect(url).toBe("https://mcp.clickhouse.cloud/mcp");
			calls.push({
				method: body.method,
				name: body.params?.name,
				auth: new Headers(init.headers).get("Authorization"),
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const text = { type: "text", text: JSON.stringify(organizations) };
			const result =
				body.method !== "tools/call"
					? { protocolVersion: "2025-06-18" }
					: form === "structured"
						? { structuredContent: organizations, content: [text] }
						: { content: [text] };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;
		return calls;
	};

	const organizationsOf = (...orgs: [string, string][]) => ({
		result: orgs.map(([id, name]) => ({
			id,
			name,
			createdAt: "2026-01-01T00:00:00.000Z",
			privateEndpoints: [],
		})),
	});

	const clickhouseToken = (sub: string) =>
		fakeJwt({
			jti: "jti-1",
			sub,
			aud: "https://mcp.clickhouse.cloud/mcp",
			iss: "https://mcp.clickhouse.cloud",
			client_id: "client-1",
			scope: "mcp:access openid profile email",
			iat: 1_700_000_000,
			exp: 1_700_003_600,
		});

	test("clickhouse_mcp names the user from the token's sub and labels it with the first organization", async () => {
		const token = clickhouseToken("user-0001");
		const calls = respondMcp(
			organizationsOf([
				"00000000-0000-4000-8000-00000000000a",
				"Example Org A",
			]),
			"text",
		);

		const identity = await probeIdentity(
			"clickhouse_mcp",
			connectorMethod(requireConnector("clickhouse_mcp")),
			token,
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "get_organizations",
			auth: `Bearer ${token}`,
		});
		expect(identity.account).toEqual({
			id: "user-0001",
			label: "Example Org A",
		});
		expect(identity.user).toEqual({ id: "user-0001", label: null });
	});

	test("clickhouse_mcp keeps one account per user whatever the organization order", async () => {
		const probe = (sub: string, ...orgs: [string, string][]) => {
			respondMcp(organizationsOf(...orgs), "structured");
			return probeIdentity(
				"clickhouse_mcp",
				connectorMethod(requireConnector("clickhouse_mcp")),
				clickhouseToken(sub),
			);
		};
		const orgA: [string, string] = [
			"00000000-0000-4000-8000-00000000000a",
			"Example Org A",
		];
		const orgB: [string, string] = [
			"00000000-0000-4000-8000-00000000000b",
			"Example Org B",
		];

		const first = await probe("user-0001", orgA, orgB);
		const reordered = await probe("user-0001", orgB, orgA);
		const other = await probe("user-0002", orgA, orgB);

		expect(first.account.id).toBe("user-0001");
		expect(reordered.account.id).toBe(first.account.id);
		expect(other.account.id).toBe("user-0002");
		expect(other.account.id).not.toBe(first.account.id);
	});

	test("a JWT access token exposes its claims to url and token-response probes", async () => {
		const base = connectorMethod(requireConnector("axiom_mcp"));
		const token = fakeJwt({ sub: "user-0001", email: "a@example.test" });

		respond({ name: "Example" });
		const fromUrl = await probeIdentity(
			"axiom_mcp",
			{
				...base,
				identity: {
					url: "https://identity.example.test/me",
					method: "GET",
					account: { id: "$.access_token_claims.sub", label: "$.name" },
				},
			},
			token,
		);
		const fromTokenResponse = await probeIdentity(
			"axiom_mcp",
			{
				...base,
				identity: {
					account: {
						id: "$.access_token_claims.sub",
						label: "$.access_token_claims.email",
					},
				},
			},
			token,
			undefined,
			{ access_token: token },
		);

		expect(fromUrl.account).toEqual({ id: "user-0001", label: "Example" });
		expect(fromTokenResponse.account).toEqual({
			id: "user-0001",
			label: "a@example.test",
		});
	});

	test("an access token that is not a JWT adds no claims", async () => {
		respondMcp(
			organizationsOf([
				"00000000-0000-4000-8000-00000000000a",
				"Example Org A",
			]),
			"structured",
		);

		await expect(
			probeIdentity(
				"clickhouse_mcp",
				connectorMethod(requireConnector("clickhouse_mcp")),
				"opaque.token",
			),
		).rejects.toThrow("returned nothing at $.access_token_claims.sub");
	});

	test("a JWT access token leaves an existing connector's identity unchanged", async () => {
		respond({ sub: "usr_01", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"axiom_mcp",
			connectorMethod(requireConnector("axiom_mcp")),
			fakeJwt({ sub: "someone-else", email: "other@example.test" }),
		);

		expect(identity.account).toEqual({ id: "usr_01", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "usr_01", label: "h@tegon.ai" });
	});

	describe("grafana_mcp", () => {
		const grafanaToken = (stackId: string, backendUrl: string) =>
			fakeJwt({
				iss: "https://mcp.grafana.com/mcp",
				sub: "user-0001-0000-0000-0000-0000-0000-00000",
				aud: ["https://mcp.grafana.com/mcp"],
				exp: 1_900_000_000,
				iat: 1_899_996_400,
				grant_id: "00000000-0000-4000-8000-000000000001",
				stack_id: stackId,
				scopes: ["grafana:read", "grafana:query"],
				backend_url: backendUrl,
			});

		const respondUserInfo = () => {
			const calls: { url: string; method?: string; name?: string }[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string };
						})
					: {};
				calls.push({ url, method: body.method, name: body.params?.name });
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const userInfo = {
					login: "example-user",
					email: "user@example.test",
					name: "Example User",
					isGrafanaAdmin: false,
					currentOrgId: 1,
					orgs: [{ orgId: 1, name: "Main Org.", role: "Admin" }],
				};
				const result =
					body.method === "tools/call"
						? { content: [{ type: "text", text: JSON.stringify(userInfo) }] }
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = (token: string) =>
			probeIdentity(
				"grafana_mcp",
				connectorMethod(requireConnector("grafana_mcp")),
				token,
			);

		test("calls user_info and names the account by the token's stack", async () => {
			const calls = respondUserInfo();

			const identity = await probe(
				grafanaToken("1000001", "https://stack-a.grafana.net"),
			);

			expect(calls[2]).toEqual({
				url: "https://mcp.grafana.com/mcp",
				method: "tools/call",
				name: "user_info",
			});
			expect(identity.account).toEqual({
				id: "1000001",
				label: "https://stack-a.grafana.net",
			});
			expect(identity.user).toEqual({
				id: "user-0001-0000-0000-0000-0000-0000-00000",
				label: "user@example.test",
			});
		});

		test("two stacks of one user are two accounts, and one stack is one", async () => {
			respondUserInfo();

			const stackA = await probe(
				grafanaToken("1000001", "https://stack-a.grafana.net"),
			);
			const stackB = await probe(
				grafanaToken("1000002", "https://stack-b.grafana.net"),
			);
			const stackAAgain = await probe(
				grafanaToken("1000001", "https://stack-a.grafana.net"),
			);

			expect(stackB.account.id).not.toBe(stackA.account.id);
			expect(stackAAgain.account.id).toBe(stackA.account.id);
			expect(stackB.user?.id).toBe(stackA.user?.id);
		});
	});

	describe("huggingface_mcp", () => {
		const authenticated = (
			id: string,
			name: string,
			credential: Record<string, unknown> = {
				type: "oauth",
				scopes: ["openid", "profile", "read-mcp"],
			},
		) => ({
			status: "authenticated",
			account: {
				id,
				type: "user",
				name,
				url: `https://huggingface.co/${name}`,
				is_pro: false,
			},
			organizations: [],
			credential,
		});

		const respondWhoami = (whoami: Record<string, unknown>) => {
			const calls: {
				url: string;
				method?: string;
				name?: string;
				auth: string | null;
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string };
						})
					: {};
				calls.push({
					url: String(url),
					method: body.method,
					name: body.params?.name,
					auth: new Headers(init.headers).get("Authorization"),
				});
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								content: [
									{ type: "text", text: "# Hugging Face authentication" },
								],
								structuredContent: whoami,
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
					{
						status: 200,
						headers: {
							"Content-Type": "application/json",
							"mcp-session-id": "sess-1",
						},
					},
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = (token: string, type?: "api_key") =>
			probeIdentity(
				"huggingface_mcp",
				connectorMethod(requireConnector("huggingface_mcp"), type),
				token,
			);

		test("asks the MCP server's hf_whoami tool and reads its structured account", async () => {
			const calls = respondWhoami(
				authenticated("000000000000000000000001", "example-user"),
			);

			const identity = await probe("hf_oauth_test");

			expect(calls[2]).toEqual({
				url: "https://huggingface.co/mcp",
				method: "tools/call",
				name: "hf_whoami",
				auth: "Bearer hf_oauth_test",
			});
			expect(identity.account).toEqual({
				id: "000000000000000000000001",
				label: "example-user",
			});
			expect(identity.user).toEqual({
				id: "000000000000000000000001",
				label: "example-user",
			});
		});

		test("two accounts are two connections, and one account by both methods is one", async () => {
			respondWhoami(authenticated("000000000000000000000001", "user-one"));
			const first = await probe("hf_oauth_one");
			respondWhoami(authenticated("000000000000000000000002", "user-two"));
			const second = await probe("hf_oauth_two");
			respondWhoami(
				authenticated("000000000000000000000001", "user-one", {
					type: "personal_access_token",
					role: "read",
				}),
			);
			const firstByToken = await probe("hf_token_one", "api_key");

			expect(second.account.id).not.toBe(first.account.id);
			expect(firstByToken.account.id).toBe(first.account.id);
		});

		test("an access token is sent as a bearer token to the same tool", async () => {
			const calls = respondWhoami(
				authenticated("000000000000000000000003", "token-user", {
					type: "personal_access_token",
					role: "fine_grained",
				}),
			);

			const identity = await probe("hf_test_token", "api_key");

			expect(calls[2]).toMatchObject({
				name: "hf_whoami",
				auth: "Bearer hf_test_token",
			});
			expect(identity.account).toEqual({
				id: "000000000000000000000003",
				label: "token-user",
			});
		});

		test("fails when the server could not verify the credential", async () => {
			respondWhoami({
				status: "authentication_unverified",
				account: null,
				organizations: [],
				credential: null,
				guidance: "Retry shortly.",
			});

			await expect(probe("hf_oauth_test")).rejects.toThrow(
				"returned nothing at $.account.id",
			);
		});
	});

	describe("miro_mcp", () => {
		const whoAmI = (userId: string, teamId: string) => ({
			user_id: userId,
			team_id: teamId,
			workspace_id: "3458764500000000201",
			org_id: "3458764500000000301",
		});

		const idToken = (email: string) =>
			fakeJwt({
				iss: "https://mcp.miro.com/",
				sub: "sub-0001",
				aud: "client-0001",
				exp: 1_900_000_000,
				iat: 1_899_996_400,
				email,
				email_verified: true,
			});

		const respondWhoAmI = (identity: ReturnType<typeof whoAmI>) => {
			const calls: {
				url: string;
				method?: string;
				auth: string | null;
				params?: { name?: string; arguments?: unknown };
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string; arguments?: unknown };
						})
					: {};
				calls.push({
					url,
					method: body.method,
					auth: new Headers(init.headers).get("Authorization"),
					params: body.params,
				});
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								structuredContent: identity,
								content: [{ type: "text", text: JSON.stringify(identity) }],
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = (tokenResponse: Record<string, unknown>) =>
			probeIdentity(
				"miro_mcp",
				connectorMethod(requireConnector("miro_mcp")),
				"opaque-access-token",
				undefined,
				{ access_token: "opaque-access-token", ...tokenResponse },
			);

		test("calls user_who_am_i and labels the user with the id_token email", async () => {
			const calls = respondWhoAmI(
				whoAmI("3458764500000000001", "3458764500000000101"),
			);

			const identity = await probe({ id_token: idToken("one@example.com") });

			expect(calls[2]).toEqual({
				url: "https://mcp.miro.com/",
				method: "tools/call",
				auth: "Bearer opaque-access-token",
				params: { name: "user_who_am_i", arguments: {} },
			});
			expect(identity.account).toEqual({
				id: "3458764500000000001",
				label: "one@example.com",
			});
			expect(identity.user).toEqual({
				id: "3458764500000000001",
				label: "one@example.com",
			});
		});

		test("keeps one account per user whatever team the user picks", async () => {
			respondWhoAmI(whoAmI("3458764500000000001", "3458764500000000101"));
			const first = await probe({ id_token: idToken("one@example.com") });
			respondWhoAmI(whoAmI("3458764500000000001", "3458764500000000102"));
			const otherTeam = await probe({ id_token: idToken("one@example.com") });
			respondWhoAmI(whoAmI("3458764500000000002", "3458764500000000101"));
			const otherUser = await probe({ id_token: idToken("two@example.com") });

			expect(otherTeam.account.id).toBe(first.account.id);
			expect(otherUser.account).toEqual({
				id: "3458764500000000002",
				label: "two@example.com",
			});
			expect(otherUser.account.id).not.toBe(first.account.id);
		});

		test("reads no claims from an id_token that is not a JWT", async () => {
			respondWhoAmI(whoAmI("3458764500000000001", "3458764500000000101"));

			const identity = await probe({ id_token: "not-a-jwt" });

			expect(identity.account).toEqual({
				id: "3458764500000000001",
				label: null,
			});
		});

		test("still connects without an id_token, with no label", async () => {
			respondWhoAmI(whoAmI("3458764500000000001", "3458764500000000101"));

			const identity = await probe({});

			expect(identity.account).toEqual({
				id: "3458764500000000001",
				label: null,
			});
		});
	});

	test("peec_mcp reads the first project from a columnar result", async () => {
		const projects = {
			columns: ["id", "name", "status"],
			rows: [["or_7499a251", "Tegon", "ACTIVE"]],
			rowCount: 1,
		};
		const calls: { method?: string; name?: string; auth: string | null }[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			calls.push({
				method: body.method,
				name: body.params?.name,
				auth: new Headers(init.headers).get("Authorization"),
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? { content: [{ type: "text", text: JSON.stringify(projects) }] }
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"peec_mcp",
			connectorMethod(requireConnector("peec_mcp")),
			"peec-test",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "list_projects",
			auth: "Bearer peec-test",
		});
		expect(identity.account).toEqual({ id: "or_7499a251", label: "Tegon" });
		expect(identity.user).toEqual({ id: "or_7499a251", label: "Tegon" });
	});

	test("posthog_mcp asks the authorization server's userinfo endpoint", async () => {
		const calls = respond({ sub: "user_01", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"posthog_mcp",
			connectorMethod(requireConnector("posthog_mcp")),
			"mcp-test",
		);

		expect(calls).toEqual([
			{
				url: "https://oauth.posthog.com/oauth/userinfo/",
				method: "GET",
				auth: "Bearer mcp-test",
			},
		]);
		expect(identity.account).toEqual({ id: "user_01", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "user_01", label: "h@tegon.ai" });
	});

	test("sazabi_mcp asks Sazabi's userinfo endpoint after OAuth", async () => {
		const calls = respond({ sub: "usr_01", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"sazabi_mcp",
			connectorMethod(requireConnector("sazabi_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.platform.sazabi.com/api/auth/oauth2/userinfo",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "usr_01", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "usr_01", label: "h@tegon.ai" });
	});

	test("prisma_mcp reads the workspace and user from /v1/me", async () => {
		const calls = respond({
			data: {
				user: { id: "usr_01", email: "h@tegon.ai", name: "H" },
				workspace: { id: "wksp_01", name: "Tegon" },
				credential: { type: "oauth", id: null, name: null },
			},
		});

		const identity = await probeIdentity(
			"prisma_mcp",
			connectorMethod(requireConnector("prisma_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.prisma.io/v1/me",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "wksp_01", label: "Tegon" });
		expect(identity.user).toEqual({ id: "usr_01", label: "h@tegon.ai" });
	});

	test("prisma_mcp gives each Prisma workspace its own account id", async () => {
		const documentedMe = {
			data: {
				user: { id: "string", email: "user@example.com", name: "string" },
				workspace: { id: "string", name: "string" },
				credential: { type: "oauth", id: "string", name: "string" },
			},
		};
		const otherMe = {
			data: {
				...documentedMe.data,
				user: { id: "usr_02", email: "o@tegon.ai", name: "O" },
				workspace: { id: "wksp_02", name: "Other" },
			},
		};
		const probe = async (payload: unknown) => {
			respond(payload);
			return probeIdentity(
				"prisma_mcp",
				connectorMethod(requireConnector("prisma_mcp")),
				"oauth-test",
			);
		};

		const documented = await probe(documentedMe);
		const other = await probe(otherMe);

		expect(documented.account).toEqual({ id: "string", label: "string" });
		expect(documented.user).toEqual({
			id: "string",
			label: "user@example.com",
		});
		expect(other.account).toEqual({ id: "wksp_02", label: "Other" });
		expect(other.account.id).not.toBe(documented.account.id);
	});

	describe("amplitude_mcp", () => {
		const context = (
			loginId: string,
			org: { id: string; name: string | null },
		) => ({
			data: {
				object: "context",
				principal: {
					object: "principal",
					login_id: loginId,
					org_id: org.id,
					org_name: org.name,
					auth_type: "oauth",
					scopes: [],
				},
				org: { ...org, object: "org" },
			},
		});

		const probe = () =>
			probeIdentity(
				"amplitude_mcp",
				connectorMethod(requireConnector("amplitude_mcp")),
				"amplitude-test",
			);

		test("reads the organization and login from the Developer API context", async () => {
			const calls = respond(
				context("one@example.com", { id: "100001", name: "Example Org" }),
			);

			const identity = await probe();

			expect(calls).toEqual([
				{
					url: "https://developer-api.amplitude.com/v1/context",
					method: "GET",
					auth: "Bearer amplitude-test",
				},
			]);
			expect(identity.account).toEqual({ id: "100001", label: "Example Org" });
			expect(identity.user).toEqual({
				id: "one@example.com",
				label: "one@example.com",
			});
		});

		test("gives one person's two organizations two account ids", async () => {
			respond(
				context("one@example.com", { id: "100001", name: "Example Org" }),
			);
			const first = await probe();
			respond(context("one@example.com", { id: "100002", name: "Sample Org" }));
			const second = await probe();

			expect(second.account).toEqual({ id: "100002", label: "Sample Org" });
			expect(second.account.id).not.toBe(first.account.id);
		});

		test("connects an organization that has no name", async () => {
			respond(context("one@example.com", { id: "100001", name: null }));

			expect((await probe()).account).toEqual({ id: "100001", label: null });
		});
	});

	test("axiom_mcp asks Axiom's userinfo endpoint after OAuth", async () => {
		const calls = respond({ sub: "usr_01", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"axiom_mcp",
			connectorMethod(requireConnector("axiom_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://authorization.axiom.co/oauth2/userinfo",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "usr_01", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "usr_01", label: "h@tegon.ai" });
	});

	test("betterstack_mcp reads the organization of the first team from Better Stack's documented teams list", async () => {
		const teamList = (organizationId: string, name: string) => ({
			data: [
				{
					id: "t123",
					type: "team",
					attributes: { name, organization_id: organizationId },
				},
			],
			pagination: {},
		});
		const connector = requireConnector("betterstack_mcp");

		for (const method of connector.methods) {
			const calls = respond(teamList("123", "Platform team"));
			const first = await probeIdentity(
				"betterstack_mcp",
				method,
				"betterstack-test",
			);

			expect(calls).toEqual([
				{
					url: "https://betterstack.com/api/v4/teams",
					method: "GET",
					auth: "Bearer betterstack-test",
				},
			]);
			expect(first.account).toEqual({ id: "123", label: "Platform team" });
			expect(first.user).toEqual({ id: "123", label: null });

			respond(teamList("456", "Payments team"));
			const second = await probeIdentity(
				"betterstack_mcp",
				method,
				"betterstack-other",
			);
			expect(second.account.id).toBe("456");
			expect(second.account.id).not.toBe(first.account.id);
		}
	});

	test("apify_mcp asks Apify's userinfo endpoint after OAuth", async () => {
		const calls = respond({ sub: "YiKoxjkaS9gjGTqhF", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"apify_mcp",
			connectorMethod(requireConnector("apify_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://console-backend.apify.com/oauth/userinfo",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({
			id: "YiKoxjkaS9gjGTqhF",
			label: "h@tegon.ai",
		});
		expect(identity.user?.id).toBe("YiKoxjkaS9gjGTqhF");
	});

	test("serpapi_mcp reads the key's account from SerpApi's Account API", async () => {
		const calls = respond({
			account_id: "5f0c2a9e1d3b4c0012ab34cd",
			api_key: "serp-test",
			account_email: "ada@example.com",
			account_status: "Active",
			plan_id: "free",
			plan_name: "Free Plan",
		});

		const identity = await probeIdentity(
			"serpapi_mcp",
			connectorMethod(requireConnector("serpapi_mcp")),
			"serp-test",
		);

		expect(calls).toEqual([
			{
				url: "https://serpapi.com/account.json?api_key=serp-test",
				method: "GET",
				auth: null,
			},
		]);
		expect(identity.account).toEqual({
			id: "5f0c2a9e1d3b4c0012ab34cd",
			label: "ada@example.com",
		});
		expect(identity.user).toEqual({
			id: "5f0c2a9e1d3b4c0012ab34cd",
			label: "ada@example.com",
		});
	});

	test("serpapi_mcp refuses a key SerpApi rejects, and its error leaves out the URL that holds the key", async () => {
		respond(null, {
			status: 401,
			body: '{"error":"Invalid API key. Your API key should be here: https://serpapi.com/manage-api-key"}',
		});

		const probe = probeIdentity(
			"serpapi_mcp",
			connectorMethod(requireConnector("serpapi_mcp")),
			"serp-wrong",
		);

		await expect(probe).rejects.toThrow(/401 .*Invalid API key/);
		await expect(probe).rejects.not.toThrow(/account\.json|serp-wrong/);
	});

	test("apify_mcp reads an API token's user from /v2/users/me", async () => {
		const calls = respond({
			data: { id: "YiKoxjkaS9gjGTqhF", username: "tegon", email: null },
		});

		const identity = await probeIdentity(
			"apify_mcp",
			connectorMethod(requireConnector("apify_mcp"), "api_key"),
			"apify_api_test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.apify.com/v2/users/me",
				method: "GET",
				auth: "Bearer apify_api_test",
			},
		]);
		expect(identity.account).toEqual({
			id: "YiKoxjkaS9gjGTqhF",
			label: "tegon",
		});
		expect(identity.user).toEqual({ id: "YiKoxjkaS9gjGTqhF", label: "tegon" });
	});

	const respondCloudflareWhoami = (whoami: Record<string, string>) => {
		const calls: { method?: string; name?: string; auth: string | null }[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			calls.push({
				method: body.method ?? `[${init.method}] ${url}`,
				name: body.params?.name,
				auth: new Headers(init.headers).get("Authorization"),
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? {
							content: [{ type: "text", text: JSON.stringify(whoami) }],
							structuredContent: whoami,
						}
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: {
						"Content-Type": "application/json",
						"mcp-session-id": "sess-1",
					},
				},
			);
		}) as unknown as typeof fetch;
		return calls;
	};

	test("cloudflare_mcp asks the MCP server's whoami tool for the OAuth user", async () => {
		const calls = respondCloudflareWhoami({
			id: "user:0123abcd",
			email: "h@tegon.ai",
		});

		const identity = await probeIdentity(
			"cloudflare_mcp",
			connectorMethod(requireConnector("cloudflare_mcp")),
			"oauth-test",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "whoami",
			auth: "Bearer oauth-test",
		});
		expect(calls.at(-1)?.method).toBe(
			"[DELETE] https://mcp.cloudflare.com/mcp",
		);
		expect(identity.account).toEqual({
			id: "user:0123abcd",
			label: "h@tegon.ai",
		});
		expect(identity.user).toEqual({ id: "user:0123abcd", label: "h@tegon.ai" });
	});

	test("cloudflare_mcp names an account API token by its account", async () => {
		const calls = respondCloudflareWhoami({
			id: "account:9f8e7d",
			name: "Tegon",
		});

		const identity = await probeIdentity(
			"cloudflare_mcp",
			connectorMethod(requireConnector("cloudflare_mcp"), "api_key"),
			"cf-token",
		);

		expect(calls[2]).toEqual({
			method: "tools/call",
			name: "whoami",
			auth: "Bearer cf-token",
		});
		expect(identity.account).toEqual({ id: "account:9f8e7d", label: "Tegon" });
		expect(identity.user).toEqual({ id: "account:9f8e7d", label: null });
	});

	test("airtable_mcp asks Airtable's whoami endpoint after OAuth", async () => {
		const calls = respond({
			id: "usrL2PNC5o3H4lBEi",
			scopes: ["data.records:read", "workspacesAndBases:read"],
		});

		const identity = await probeIdentity(
			"airtable_mcp",
			connectorMethod(requireConnector("airtable_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.airtable.com/v0/meta/whoami",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "usrL2PNC5o3H4lBEi", label: null });
		expect(identity.user).toEqual({ id: "usrL2PNC5o3H4lBEi", label: null });
	});

	test("airtable_mcp gives two Airtable users two account ids", async () => {
		const method = connectorMethod(requireConnector("airtable_mcp"));
		const accountIdFor = async (whoami: unknown) => {
			respond(whoami);
			const identity = await probeIdentity(
				"airtable_mcp",
				method,
				"oauth-test",
			);
			return identity.account.id;
		};

		const first = await accountIdFor({ id: "usrL2PNC5o3H4lBEi" });
		const second = await accountIdFor({
			email: "foo@bar.com",
			id: "usrQ8xWm3TnRk2YpA",
		});

		expect(first).toBe("usrL2PNC5o3H4lBEi");
		expect(second).toBe("usrQ8xWm3TnRk2YpA");
		expect(first).not.toBe(second);
	});

	test("zapier_mcp asks Zapier's userinfo endpoint after OAuth", async () => {
		const calls = respond({ sub: "12345", email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"zapier_mcp",
			connectorMethod(requireConnector("zapier_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://mcp.zapier.com/api/v1/oauth/userinfo",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "12345", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "12345", label: "h@tegon.ai" });
	});

	test("zapier_mcp keys each account by the OIDC userinfo sub", async () => {
		const oidcCoreExample = {
			sub: "248289761001",
			name: "Jane Doe",
			given_name: "Jane",
			family_name: "Doe",
			preferred_username: "j.doe",
			email: "janedoe@example.com",
			picture: "http://example.com/janedoe/me.jpg",
		};
		const method = connectorMethod(requireConnector("zapier_mcp"));

		respond(oidcCoreExample);
		const jane = await probeIdentity("zapier_mcp", method, "token-a");
		respond({ ...oidcCoreExample, sub: "90342.ASDFJWFA", email: undefined });
		const other = await probeIdentity("zapier_mcp", method, "token-b");

		expect(jane.account).toEqual({
			id: "248289761001",
			label: "janedoe@example.com",
		});
		expect(other.account?.id).toBe("90342.ASDFJWFA");
		expect(other.account?.id).not.toBe(jane.account?.id);
	});

	test("clickup_mcp asks the MCP server's clickup_get_user tool", async () => {
		const signedIn = {
			id: 183,
			username: "Harshith",
			email: "h@tegon.ai",
			timezone: "Asia/Kolkata",
			current_time: "2026-12-16T15:00:00+05:30",
		};
		const calls: {
			url: string;
			method?: string;
			auth: string | null;
			params?: { name?: string; arguments?: unknown };
		}[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string; arguments?: unknown };
					})
				: {};
			calls.push({
				url: String(url),
				method: body.method,
				auth: new Headers(init.headers).get("Authorization"),
				params: body.params,
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? { content: [{ type: "text", text: JSON.stringify(signedIn) }] }
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"clickup_mcp",
			connectorMethod(requireConnector("clickup_mcp")),
			"oauth-test",
		);

		expect(calls[2]).toEqual({
			url: "https://mcp.clickup.com/mcp",
			method: "tools/call",
			auth: "Bearer oauth-test",
			params: { name: "clickup_get_user", arguments: {} },
		});
		expect(identity.account).toEqual({ id: "183", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "183", label: "Harshith" });
	});

	test("clickup_mcp reads a distinct numeric user id from structuredContent", async () => {
		const signedIn = (id: number, username: string, email: string) => ({
			id,
			username,
			email,
			initials: "TU",
			color: "#7b68ee",
			timezone: "UTC",
			week_start_day: "sunday",
			current_time: "2026-01-01T09:00:00+00:00",
			current_time_utc: "2026-01-01T09:00:00Z",
			utc_offset: "+00:00",
			day_of_week: "Thursday",
		});
		const probeWith = (user: ReturnType<typeof signedIn>) => {
			globalThis.fetch = (async (_url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as { id?: number; method?: string })
					: {};
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								structuredContent: user,
								content: [{ type: "text", text: JSON.stringify(user) }],
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
					{
						status: 200,
						headers: { "Content-Type": "application/json" },
					},
				);
			}) as unknown as typeof fetch;
			return probeIdentity(
				"clickup_mcp",
				connectorMethod(requireConnector("clickup_mcp")),
				"oauth-test",
			);
		};

		const first = await probeWith(
			signedIn(1001, "Test User One", "one@example.com"),
		);
		const second = await probeWith(
			signedIn(2002, "Test User Two", "two@example.com"),
		);

		expect(first.account).toEqual({ id: "1001", label: "one@example.com" });
		expect(first.user).toEqual({ id: "1001", label: "Test User One" });
		expect(second.account).toEqual({ id: "2002", label: "two@example.com" });
		expect(second.account.id).not.toBe(first.account.id);
	});

	const respondMcpToolResult = (toolResult: Record<string, unknown>) => {
		const calls: {
			url: string;
			method?: string;
			auth: string | null;
			params?: { name?: string; arguments?: unknown };
		}[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string; arguments?: unknown };
					})
				: {};
			calls.push({
				url: String(url),
				method: body.method,
				auth: new Headers(init.headers).get("Authorization"),
				params: body.params,
			});
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? toolResult
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			);
		}) as unknown as typeof fetch;
		return calls;
	};

	const textItem = (text: string) => ({ type: "text", text });

	describe("apollo_mcp", () => {
		const profile = (id: string, email: string) => ({
			content: [
				textItem(
					JSON.stringify({
						id,
						team_id: "6a1b2c3d4e5f6a7b8c9d0e1f",
						first_name: "Test",
						last_name: "User",
						email,
						time_zone: "UTC",
					}),
				),
			],
		});

		const probe = () =>
			probeIdentity(
				"apollo_mcp",
				connectorMethod(requireConnector("apollo_mcp")),
				"oauth-test",
			);

		test("reads the signed-in user from the profile tool's JSON text", async () => {
			const calls = respondMcpToolResult(
				profile("5f0c1a2b3c4d5e6f7a8b9c01", "one@example.com"),
			);

			const identity = await probe();

			expect(calls[2]).toEqual({
				url: "https://mcp.apollo.io/mcp",
				method: "tools/call",
				auth: "Bearer oauth-test",
				params: { name: "apollo_users_api_profile", arguments: {} },
			});
			const user = { id: "5f0c1a2b3c4d5e6f7a8b9c01", label: "one@example.com" };
			expect(identity).toEqual({ account: user, user });
		});

		test("gives two users on one team two account ids", async () => {
			respondMcpToolResult(
				profile("5f0c1a2b3c4d5e6f7a8b9c01", "one@example.com"),
			);
			const first = await probe();
			respondMcpToolResult(
				profile("5f0c1a2b3c4d5e6f7a8b9c02", "two@example.com"),
			);
			const second = await probe();

			expect(first.account.id).toBe("5f0c1a2b3c4d5e6f7a8b9c01");
			expect(second.account.id).toBe("5f0c1a2b3c4d5e6f7a8b9c02");
		});
	});

	describe("webflow_mcp", () => {
		const sessionNotice = textItem(
			"[session_id issued - see this tool's session_id parameter description] ses_000000000000000000000000000",
		);

		const workspaceList = (
			workspaces: { id: string; name: string; slug: string }[],
		) => ({
			content: [
				sessionNotice,
				textItem(
					JSON.stringify({
						label: "identity",
						action: "list_workspaces",
						result: { workspaces },
					}),
				),
			],
		});

		const studio = {
			id: "64f0000000000000000000a1",
			name: "Example Studio",
			slug: "example-studio",
		};
		const agency = {
			id: "64f0000000000000000000b2",
			name: "Sample Agency",
			slug: "sample-agency",
		};

		const probe = () =>
			probeIdentity(
				"webflow_mcp",
				connectorMethod(requireConnector("webflow_mcp")),
				"webflow-test",
			);

		test("reads the authorized workspace from the item after the session notice", async () => {
			const calls = respondMcpToolResult(workspaceList([studio]));

			const identity = await probe();

			expect(calls[2]).toEqual({
				url: "https://mcp.webflow.com/mcp",
				method: "tools/call",
				auth: "Bearer webflow-test",
				params: {
					name: "data_workspaces_tool",
					arguments: {
						actions: [{ label: "identity", list_workspaces: {} }],
						session_id: "start",
						agent_id: "paradev|connector|k3n9x",
						context: expect.any(String),
					},
				},
			});
			expect(identity.account).toEqual({ id: studio.id, label: studio.name });
			expect(identity.user).toEqual({ id: studio.id, label: studio.name });
		});

		test("gives two workspaces two account ids", async () => {
			respondMcpToolResult(workspaceList([studio]));
			const first = await probe();
			respondMcpToolResult(workspaceList([agency]));
			const second = await probe();

			expect(first.account.id).toBe(studio.id);
			expect(second.account).toEqual({ id: agency.id, label: agency.name });
		});

		test("shows the validation error that follows the session notice", async () => {
			respondMcpToolResult({
				isError: true,
				content: [
					sessionNotice,
					textItem(
						"Input validation error: Invalid arguments for tool data_workspaces_tool: actions.0.label: Invalid input: expected string, received undefined",
					),
				],
			});

			await expect(probe()).rejects.toThrow(
				"actions.0.label: Invalid input: expected string, received undefined",
			);
		});

		test("fails when the workspace list is empty", async () => {
			respondMcpToolResult(workspaceList([]));

			await expect(probe()).rejects.toThrow(
				"returned nothing at $.result.workspaces[0].id",
			);
		});
	});

	describe("MCP identity results of other connectors", () => {
		const member = (id: string) => ({
			id,
			email: `${id}@example.com`,
			displayName: `Test ${id}`,
		});

		const probe = () =>
			probeIdentity(
				"launchdarkly_mcp",
				connectorMethod(requireConnector("launchdarkly_mcp")),
				"ld-oauth-test",
			);

		test("reads the first text item when several are JSON", async () => {
			respondMcpToolResult({
				content: [
					textItem(JSON.stringify(member("one"))),
					textItem(JSON.stringify(member("two"))),
				],
			});

			expect((await probe()).account.id).toBe("one");
		});

		test("prefers structuredContent to JSON text", async () => {
			respondMcpToolResult({
				structuredContent: member("one"),
				content: [textItem(JSON.stringify(member("two")))],
			});

			expect((await probe()).account.id).toBe("one");
		});

		test("quotes the first text item when none is JSON", async () => {
			respondMcpToolResult({
				content: [textItem("Signed in."), textItem("Welcome back.")],
			});

			await expect(probe()).rejects.toThrow(
				/^Connector "launchdarkly_mcp" identity tool returned text that is not JSON: Signed in\.$/,
			);
		});

		test("reads a JSON string that holds JSON", async () => {
			respondMcpToolResult({
				content: [textItem(JSON.stringify(JSON.stringify(member("one"))))],
			});

			expect((await probe()).account.id).toBe("one");
		});

		test("prefers a later JSON item to JSON after prose", async () => {
			respondMcpToolResult({
				content: [
					textItem(`Signed in as:\n\n${JSON.stringify(member("one"))}`),
					textItem(JSON.stringify(member("two"))),
				],
			});

			expect((await probe()).account.id).toBe("two");
		});

		test("reads the JSON object after a prose paragraph", async () => {
			respondMcpToolResult({
				content: [
					textItem(
						`Signed in as:\r\n \t\r\n${JSON.stringify(member("one"), null, 2)}\n`,
					),
				],
			});

			expect((await probe()).account.id).toBe("one");
		});

		test.each([
			["no blank line before it", `Signed in as: {"id":"one"}`],
			["only a line break before it", `Signed in as:\n{"id":"one"}`],
			["text after it", `Signed in as:\n\n{"id":"one"}\n\nWelcome.`],
			["an array", `Signed in as:\n\n[{"id":"one"}]`],
			["a string", `Signed in as:\n\n"one"`],
			["a second paragraph", 'Signed in.\n\nWelcome.\n\n{"id":"one"}'],
			["no JSON", "Signed in.\n\nWelcome back."],
		])("refuses prose with %s", async (_, text) => {
			respondMcpToolResult({ content: [textItem(text)] });

			await expect(probe()).rejects.toThrow(
				`Connector "launchdarkly_mcp" identity tool returned text that is not JSON: ${text}`,
			);
		});

		test("still fails an errored result that has JSON after prose", async () => {
			respondMcpToolResult({
				isError: true,
				content: [
					textItem(`Not authorized.\n\n${JSON.stringify(member("one"))}`),
				],
			});

			await expect(probe()).rejects.toThrow(
				'Connector "launchdarkly_mcp" identity tool errored: Not authorized.',
			);
		});

		test("keeps the error text of a single item", async () => {
			respondMcpToolResult({
				isError: true,
				content: [textItem("Not authorized.")],
			});

			await expect(probe()).rejects.toThrow(
				/^Connector "launchdarkly_mcp" identity tool errored: Not authorized\.$/,
			);
		});
	});

	describe("launchdarkly_mcp", () => {
		const member = (id: string, email: string, displayName: string) => ({
			id,
			email,
			firstName: displayName.split(" ")[0],
			lastName: displayName.split(" ")[1],
			displayName,
			teams: [{ key: "platform", name: "Platform" }],
		});

		const respondMemberSelf = (
			result: ReturnType<typeof member>,
			form: "text" | "structured",
		) => {
			const calls: {
				url: string;
				method?: string;
				auth: string | null;
				params?: { name?: string; arguments?: unknown };
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string; arguments?: unknown };
						})
					: {};
				calls.push({
					url: String(url),
					method: body.method ?? `[${init.method}]`,
					auth: new Headers(init.headers).get("Authorization"),
					params: body.params,
				});
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const text = JSON.stringify(result);
				const reply =
					body.method === "tools/call"
						? form === "structured"
							? {
									structuredContent: result,
									content: [{ type: "text", text }],
								}
							: { content: [{ type: "text", text }] }
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result: reply }),
					{
						status: 200,
						headers: {
							"Content-Type": "application/json",
							"mcp-session-id": "ld-session",
						},
					},
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = () =>
			probeIdentity(
				"launchdarkly_mcp",
				connectorMethod(requireConnector("launchdarkly_mcp")),
				"ld-oauth-test",
			);

		test("asks the MCP server's get-member-self tool with no arguments", async () => {
			const calls = respondMemberSelf(
				member("000000000000000000000001", "one@example.com", "Test One"),
				"text",
			);

			const identity = await probe();

			expect(calls[2]).toEqual({
				url: "https://mcp.launchdarkly.com/mcp",
				method: "tools/call",
				auth: "Bearer ld-oauth-test",
				params: { name: "get-member-self", arguments: {} },
			});
			expect(calls.at(-1)?.method).toBe("[DELETE]");
			expect(identity.account).toEqual({
				id: "000000000000000000000001",
				label: "one@example.com",
			});
			expect(identity.user).toEqual({
				id: "000000000000000000000001",
				label: "Test One",
			});
		});

		test("gives two members two account ids", async () => {
			respondMemberSelf(
				member("000000000000000000000001", "one@example.com", "Test One"),
				"structured",
			);
			const first = await probe();
			respondMemberSelf(
				member("000000000000000000000002", "two@example.com", "Test Two"),
				"structured",
			);
			const second = await probe();

			expect(first.account).toEqual({
				id: "000000000000000000000001",
				label: "one@example.com",
			});
			expect(second.account).toEqual({
				id: "000000000000000000000002",
				label: "two@example.com",
			});
			expect(second.account.id).not.toBe(first.account.id);
		});
	});

	const respondMondayGraphql = (payload: unknown) => {
		const calls: {
			url: string;
			method?: string;
			auth: string | null;
			apiVersion: string | null;
			body: unknown;
		}[] = [];
		globalThis.fetch = (async (url: string, init: RequestInit) => {
			const headers = new Headers(init.headers);
			calls.push({
				url: String(url),
				method: init.method,
				auth: headers.get("Authorization"),
				apiVersion: headers.get("API-Version"),
				body: init.body ? JSON.parse(String(init.body)) : undefined,
			});
			return new Response(JSON.stringify(payload), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}) as unknown as typeof fetch;
		return calls;
	};

	test.each([
		"oauth2",
		"api_key",
	] as const)("monday_mcp reads the user and account from the GraphQL API for %s", async (type) => {
		const probe = async (userId: string, accountName: string) => {
			const calls = respondMondayGraphql({
				data: {
					me: {
						id: userId,
						name: "Test User",
						account: { id: "9000001", name: accountName },
					},
				},
			});
			const identity = await probeIdentity(
				"monday_mcp",
				connectorMethod(requireConnector("monday_mcp"), type),
				"monday-token",
			);
			return { calls, identity };
		};

		const first = await probe("40000003", "Acme");
		const second = await probe("40000004", "Example Co");

		expect(first.calls).toEqual([
			{
				url: "https://api.monday.com/v2",
				method: "POST",
				auth: "monday-token",
				apiVersion: "2026-10",
				body: { query: "query { me { id name account { id name } } }" },
			},
		]);
		expect(first.identity).toEqual({
			account: { id: "40000003", label: "Acme" },
			user: { id: "40000003", label: "Test User" },
		});
		expect(second.identity.account).toEqual({
			id: "40000004",
			label: "Example Co",
		});
	});

	test("monday_mcp refuses a token the GraphQL API does not accept", async () => {
		respondMondayGraphql({
			errors: [{ message: "Not Authenticated" }],
			account_id: null,
		});

		await expect(
			probeIdentity(
				"monday_mcp",
				connectorMethod(requireConnector("monday_mcp")),
				"bad-token",
			),
		).rejects.toThrow("returned nothing at $.data.me.id");
	});

	describe("netlify_mcp", () => {
		const netlifyUser = (id: string, fullName: string, email: string) => ({
			id,
			uid: null,
			full_name: fullName,
			avatar_url: "https://example.com/avatar.png",
			email,
			affiliate_id: "",
			site_count: 3,
			created_at: "2026-01-01T00:00:00.000Z",
			last_login: "2026-12-01T00:00:00.000Z",
			login_providers: ["email"],
			account_id: `team-${id}`,
		});

		const respondNetlify = (user: Record<string, unknown>) => {
			const calls: {
				url: string;
				method?: string;
				auth: string | null;
				params?: { name?: string; arguments?: unknown };
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string; arguments?: unknown };
						})
					: {};
				calls.push({
					url: String(url),
					method: body.method,
					auth: new Headers(init.headers).get("Authorization"),
					params: body.params,
				});
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								content: [
									{
										type: "text",
										text: JSON.stringify(JSON.stringify(user)),
									},
								],
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result })}\n\n`,
					{
						status: 200,
						headers: { "Content-Type": "text/event-stream" },
					},
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probeNetlify = () =>
			probeIdentity(
				"netlify_mcp",
				connectorMethod(requireConnector("netlify_mcp")),
				"oauth-test",
			);

		test("asks the get-user operation of netlify-user-services-reader", async () => {
			const calls = respondNetlify(
				netlifyUser(
					"5f0c1a2b3c4d5e6f7a8b9c0d",
					"Test User",
					"test@example.com",
				),
			);

			const identity = await probeNetlify();

			expect(calls[2]).toEqual({
				url: "https://mcp.netlify.com/mcp",
				method: "tools/call",
				auth: "Bearer oauth-test",
				params: {
					name: "netlify-user-services-reader",
					arguments: {
						selectSchema: { operation: "get-user", params: {} },
					},
				},
			});
			expect(identity.account).toEqual({
				id: "5f0c1a2b3c4d5e6f7a8b9c0d",
				label: "test@example.com",
			});
			expect(identity.user).toEqual({
				id: "5f0c1a2b3c4d5e6f7a8b9c0d",
				label: "Test User",
			});
		});

		test("gives two Netlify users different account ids", async () => {
			respondNetlify(
				netlifyUser(
					"aaaaaaaaaaaaaaaaaaaaaaaa",
					"Test User One",
					"one@example.com",
				),
			);
			const first = await probeNetlify();
			respondNetlify(
				netlifyUser(
					"bbbbbbbbbbbbbbbbbbbbbbbb",
					"Test User Two",
					"two@example.com",
				),
			);
			const second = await probeNetlify();

			expect(first.account.id).toBe("aaaaaaaaaaaaaaaaaaaaaaaa");
			expect(second.account.id).toBe("bbbbbbbbbbbbbbbbbbbbbbbb");
			expect(second.account.label).toBe("two@example.com");
		});
	});

	describe("attio_mcp", () => {
		const PERSON = "00000000-0000-4000-8000-0000000000aa";
		const WORKSPACE_A = "00000000-0000-4000-8000-000000000001";
		const WORKSPACE_B = "00000000-0000-4000-8000-000000000002";

		const attioToken = (workspace: { workspace_id?: string }) =>
			fakeJwt({
				iss: "https://app.attio.com",
				aud: "https://mcp.attio.com/mcp",
				client_id: "00000000-0000-4000-8000-0000000000c1",
				sub: PERSON,
				sid: "00000000-0000-4000-8000-0000000000d1",
				jti: "00000000-0000-4000-8000-0000000000e1",
				iat: 1_899_913_600,
				exp: 1_900_000_000,
				scope: "openid offline_access mcp email",
				...workspace,
			});

		const respondWhoami = (workspaceName: string) => {
			const calls: {
				url: string;
				method?: string;
				params?: { name?: string; arguments?: unknown };
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: { name?: string; arguments?: unknown };
						})
					: {};
				calls.push({ url, method: body.method, params: body.params });
				if (init.method === "DELETE")
					return new Response(null, { status: 204 });
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								structuredContent: {
									workspace_member_id: "00000000-0000-4000-8000-0000000000b1",
									email: "user@example.test",
									name: "Example User",
									access_level: "member",
									workspace_slug: "example",
									workspace_name: workspaceName,
									teams: [],
								},
								content: [
									{
										type: "text",
										text: `Example User is a member of ${workspaceName}.`,
									},
								],
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = (token: string) =>
			probeIdentity(
				"attio_mcp",
				connectorMethod(requireConnector("attio_mcp")),
				token,
			);

		test("names the token's workspace from whoami's structured result, not its prose", async () => {
			const calls = respondWhoami("Workspace A");

			const identity = await probe(attioToken({ workspace_id: WORKSPACE_A }));

			expect(calls[2]).toEqual({
				url: "https://mcp.attio.com/mcp",
				method: "tools/call",
				params: { name: "whoami", arguments: {} },
			});
			expect(identity.account).toEqual({
				id: WORKSPACE_A,
				label: "Workspace A",
			});
			expect(identity.user).toEqual({ id: PERSON, label: "user@example.test" });
		});

		test("two workspaces of one person are two accounts, and one workspace is one", async () => {
			respondWhoami("Workspace A");
			const first = await probe(attioToken({ workspace_id: WORKSPACE_A }));
			respondWhoami("Workspace B");
			const second = await probe(attioToken({ workspace_id: WORKSPACE_B }));
			respondWhoami("Workspace A renamed");
			const firstAgain = await probe(attioToken({ workspace_id: WORKSPACE_A }));

			expect(second.account.id).not.toBe(first.account.id);
			expect(firstAgain.account.id).toBe(first.account.id);
			expect(second.user?.id).toBe(first.user?.id);
		});

		test("fails the connect when the token names no workspace", async () => {
			respondWhoami("Workspace A");

			await expect(probe(attioToken({}))).rejects.toThrow(
				"returned nothing at $.access_token_claims.workspace_id",
			);
		});
	});

	describe("postman_mcp", () => {
		const postmanUser = (user: {
			id?: number;
			teamId: number;
			teamName: string;
		}) => ({
			user: {
				sub: "00000000-0000-4000-8000-0000000000aa",
				username: "example-user",
				email: "user@example.test",
				fullName: "Example User",
				avatar: null,
				isPublic: false,
				emailVerified: true,
				teamDomain: "",
				roles: ["user"],
				...user,
			},
		});

		const respondTool = (result: Record<string, unknown>) => {
			const calls: { url: string; auth: string | null; params?: unknown }[] =
				[];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = init.body
					? (JSON.parse(String(init.body)) as {
							id?: number;
							method?: string;
							params?: unknown;
						})
					: {};
				if (body.id === undefined) return new Response(null, { status: 202 });
				const isTool = body.method === "tools/call";
				if (isTool)
					calls.push({
						url,
						auth: new Headers(init.headers).get("authorization"),
						params: body.params,
					});
				return new Response(
					JSON.stringify({
						jsonrpc: "2.0",
						id: body.id,
						result: isTool ? result : { protocolVersion: "2025-06-18" },
					}),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const asText = (payload: unknown) => ({
			content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
		});

		const probe = (type: "oauth2" | "api_key" = "oauth2") =>
			probeIdentity(
				"postman_mcp",
				connectorMethod(requireConnector("postman_mcp"), type),
				"postman-token",
			);

		test.each([
			"oauth2",
			"api_key",
		] as const)("reads the user and team from getAuthenticatedUser for %s", async (type) => {
			const calls = respondTool(
				asText(postmanUser({ id: 10000001, teamId: 101, teamName: "Team A" })),
			);

			const identity = await probe(type);

			expect(calls).toEqual([
				{
					url: "https://mcp.postman.com/mcp",
					auth: "Bearer postman-token",
					params: { name: "getAuthenticatedUser", arguments: {} },
				},
			]);
			expect(identity).toEqual({
				account: { id: "10000001", label: "Team A" },
				user: { id: "10000001", label: "user@example.test" },
			});
		});

		test("connects a user who is in no team", async () => {
			respondTool(
				asText(postmanUser({ id: 10000003, teamId: 0, teamName: "" })),
			);

			const identity = await probe();

			expect(identity.account.id).toBe("10000003");
			expect(identity.user?.label).toBe("user@example.test");
		});

		test("fails the connect when Postman names no user ID or refuses the token", async () => {
			respondTool(asText(postmanUser({ teamId: 101, teamName: "Team A" })));
			await expect(probe()).rejects.toThrow("returned nothing at $.user.id");

			respondTool({
				isError: true,
				content: [{ type: "text", text: "API request failed: 401" }],
			});
			await expect(probe()).rejects.toThrow("API request failed: 401");
		});
	});

	describe("railway_mcp", () => {
		const idToken = (sub: string, email?: string) =>
			fakeJwt({
				iss: "https://backboard.railway.com",
				aud: "client-0001",
				sub,
				iat: 1_899_996_400,
				exp: 1_900_000_000,
				...(email ? { email, email_verified: true } : {}),
			});

		const probe = (tokenResponse: Record<string, unknown>) =>
			probeIdentity(
				"railway_mcp",
				connectorMethod(requireConnector("railway_mcp")),
				"opaque-access-token",
				undefined,
				{
					access_token: "opaque-access-token",
					expires_in: 3600,
					token_type: "Bearer",
					...tokenResponse,
				},
			);

		test("names the signed-in user from the id_token and sends no request", async () => {
			globalThis.fetch = (async () => {
				throw new Error("the probe must not send a request");
			}) as unknown as typeof fetch;

			const identity = await probe({
				id_token: idToken("user_0001", "one@example.com"),
			});

			const user = { id: "user_0001", label: "one@example.com" };
			expect(identity).toEqual({ account: user, user });
		});

		test("gives two users two accounts, and one user the same account", async () => {
			const first = await probe({
				id_token: idToken("user_0001", "one@example.com"),
			});
			const second = await probe({
				id_token: idToken("user_0002", "two@example.com"),
			});
			const firstAgain = await probe({
				id_token: idToken("user_0001", "renamed@example.com"),
			});

			expect(second.account.id).not.toBe(first.account.id);
			expect(firstAgain.account.id).toBe(first.account.id);
		});

		test("still connects when the id_token carries no email", async () => {
			const identity = await probe({ id_token: idToken("user_0001") });

			expect(identity.account).toEqual({ id: "user_0001", label: null });
		});

		test("fails the connect when the token response has no id_token", async () => {
			await expect(probe({})).rejects.toThrow(
				"returned nothing at $.id_token_claims.sub",
			);
		});
	});

	describe("clerk_mcp", () => {
		const PERSON = "user_exampleperson";
		const WORKSPACE_A = "org_exampleworkspacea";
		const WORKSPACE_B = "org_exampleworkspaceb";

		const whoami = (
			workspaceId: string,
			more: Record<string, unknown> = {},
		): Record<string, unknown> => ({
			user_id: PERSON,
			workspace_id: workspaceId,
			oauth_client_id:
				"https://api.test/api/connectors/clerk_mcp/client-metadata",
			scopes: ["user:org:read"],
			...more,
		});

		const respondWhoami = (structuredContent: Record<string, unknown>) => {
			const calls: {
				url: string;
				method?: string;
				auth: string | null;
				params?: { name?: string; arguments?: unknown };
			}[] = [];
			globalThis.fetch = (async (url: string, init: RequestInit) => {
				const body = JSON.parse(String(init.body)) as {
					id?: number;
					method?: string;
					params?: { name?: string; arguments?: unknown };
				};
				calls.push({
					url,
					method: body.method,
					auth: new Headers(init.headers).get("Authorization"),
					params: body.params,
				});
				if (body.id === undefined) return new Response(null, { status: 202 });
				const result =
					body.method === "tools/call"
						? {
								structuredContent,
								content: [{ type: "text", text: "Signed in to Clerk." }],
							}
						: { protocolVersion: "2025-06-18" };
				return new Response(
					`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result })}\n\n`,
					{ status: 200, headers: { "Content-Type": "text/event-stream" } },
				);
			}) as unknown as typeof fetch;
			return calls;
		};

		const probe = (tokenResponse: Record<string, unknown> = {}) =>
			probeIdentity(
				"clerk_mcp",
				connectorMethod(requireConnector("clerk_mcp")),
				"clerk-test",
				undefined,
				{ access_token: "clerk-test", ...tokenResponse },
			);

		const idToken = fakeJwt({
			iss: "https://clerk.clerk.com",
			sub: PERSON,
			org_id: WORKSPACE_A,
			email: "user@example.test",
		});

		test("names the workspace from whoami and the person from the id_token", async () => {
			const calls = respondWhoami(whoami(WORKSPACE_A));

			const identity = await probe({ id_token: idToken });

			expect(calls[2]).toEqual({
				url: "https://mcp.clerk.com/mcp",
				method: "tools/call",
				auth: "Bearer clerk-test",
				params: { name: "whoami", arguments: {} },
			});
			expect(identity).toEqual({
				account: { id: WORKSPACE_A, label: WORKSPACE_A },
				user: { id: PERSON, label: "user@example.test" },
			});
		});

		test("a grant for several workspaces is keyed on the default one", async () => {
			respondWhoami(
				whoami(WORKSPACE_B, {
					workspaces: [
						{ id: WORKSPACE_A, name: "Workspace A", default: false },
						{ id: WORKSPACE_B, name: "Workspace B", default: true },
					],
				}),
			);

			expect((await probe({ id_token: idToken })).account.id).toBe(WORKSPACE_B);
		});

		test("still connects without an id_token or a user id", async () => {
			respondWhoami(whoami(WORKSPACE_A, { user_id: null }));

			expect(await probe()).toEqual({
				account: { id: WORKSPACE_A, label: WORKSPACE_A },
				user: null,
			});
		});
	});

	describe("sanity_mcp", () => {
		const account = (id: string, email: string) => ({
			user: {
				id,
				name: "Test User",
				email,
				sanityUserId: `s-${id}`,
				givenName: "Test",
				familyName: "User",
				profileImage: "https://example.com/avatar.png",
				tosAcceptedAt: "2026-01-01T00:00:00.000Z",
				provider: "google",
				mcpAuthMethod: "OAuth",
			},
		});

		const whoami = (id: string, email: string) => ({
			content: [
				textItem(
					`Authenticated Sanity account. When answering account or access questions, report the returned name, email, provider, and MCP authentication method:\n\n${JSON.stringify(account(id, email))}`,
				),
			],
		});

		const probe = () =>
			probeIdentity(
				"sanity_mcp",
				connectorMethod(requireConnector("sanity_mcp")),
				"opaque-access-token",
			);

		test("reads the signed-in user from the JSON after the prose", async () => {
			const calls = respondMcpToolResult(
				whoami("gA0000001", "one@example.com"),
			);

			const identity = await probe();

			expect(calls[2]).toEqual({
				url: "https://mcp.sanity.io",
				method: "tools/call",
				auth: "Bearer opaque-access-token",
				params: { name: "whoami", arguments: {} },
			});
			const user = { id: "gA0000001", label: "one@example.com" };
			expect(identity).toEqual({ account: user, user });
		});

		test("keeps two Sanity accounts with one email apart", async () => {
			respondMcpToolResult(whoami("gA0000001", "one@example.com"));
			const first = await probe();
			respondMcpToolResult(whoami("gB0000002", "one@example.com"));
			const second = await probe();

			expect(first.account.id).toBe("gA0000001");
			expect(second.account.id).toBe("gB0000002");
		});
	});

	test("sazabi_mcp reads a secret key's organization from /v1/me", async () => {
		const calls = respond({
			credentialType: "secret",
			organization: { id: "org_01", name: "Tegon", slug: "tegon" },
			keyName: "paradev",
			projectId: null,
		});

		const identity = await probeIdentity(
			"sazabi_mcp",
			connectorMethod(requireConnector("sazabi_mcp"), "api_key"),
			"sk-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.sazabi.com/v1/me",
				method: "GET",
				auth: "Bearer sk-test",
			},
		]);
		expect(identity.account).toEqual({ id: "org_01", label: "Tegon" });
		expect(identity.user).toEqual({ id: "org_01", label: "paradev" });
	});

	test("inngest_mcp reads the account under data", async () => {
		const calls = respond({
			data: { id: "acct_01", email: "h@tegon.ai", name: "Tegon" },
			metadata: {},
		});

		const identity = await probeIdentity(
			"inngest_mcp",
			connectorMethod(requireConnector("inngest_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.inngest.com/v2/account",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "acct_01", label: "Tegon" });
		expect(identity.user).toEqual({ id: "acct_01", label: "h@tegon.ai" });
	});

	test("supabase_mcp reads the authorized organization", async () => {
		const calls = respond([{ id: "org_01", name: "Tegon" }]);

		const identity = await probeIdentity(
			"supabase_mcp",
			connectorMethod(requireConnector("supabase_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.supabase.com/v1/organizations",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "org_01", label: "Tegon" });
		expect(identity.user).toEqual({ id: "org_01", label: "Tegon" });
	});

	test("planetscale_mcp keys on email, since PlanetScale's sub is pairwise per client", async () => {
		const calls = respond({ sub: "pairwise_01", email: "h@paradev.com" });

		const identity = await probeIdentity(
			"planetscale_mcp",
			connectorMethod(requireConnector("planetscale_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://auth.planetscale.com/oauth/userinfo",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({
			id: "h@paradev.com",
			label: "h@paradev.com",
		});
		expect(identity.user).toEqual({
			id: "h@paradev.com",
			label: "h@paradev.com",
		});
	});

	test("traceroot_mcp names an OAuth grant's project and person from /whoami/check", async () => {
		const calls = respond({
			kind: "oauth",
			project_id: "p_123",
			project_name: "Checkout agent",
			project_url: "https://app.traceroot.ai/projects/p_123/home",
			identity: {
				user_id: "u_123",
				name: "Hana",
				email: "h@paradev.com",
				api_key_name: null,
			},
		});

		const identity = await probeIdentity(
			"traceroot_mcp",
			connectorMethod(requireConnector("traceroot_mcp")),
			"oauth-test",
		);

		expect(calls).toEqual([
			{
				url: "https://app.traceroot.ai/api/v1/public/whoami/check",
				method: "GET",
				auth: "Bearer oauth-test",
			},
		]);
		expect(identity.account).toEqual({ id: "p_123", label: "Checkout agent" });
		expect(identity.user).toEqual({ id: "u_123", label: "h@paradev.com" });
	});

	test("traceroot_mcp names an API key's project and key from /whoami/check", async () => {
		const calls = respond({
			kind: "api_key",
			project_id: "p_123",
			project_name: "Checkout agent",
			project_url: "https://app.traceroot.ai/projects/p_123/home",
			identity: {
				user_id: null,
				name: null,
				email: null,
				api_key_name: "paradev",
			},
		});

		const identity = await probeIdentity(
			"traceroot_mcp",
			connectorMethod(requireConnector("traceroot_mcp"), "api_key"),
			"tr-test",
		);

		expect(calls).toEqual([
			{
				url: "https://app.traceroot.ai/api/v1/public/whoami/check",
				method: "GET",
				auth: "Bearer tr-test",
			},
		]);
		expect(identity.account).toEqual({ id: "p_123", label: "Checkout agent" });
		expect(identity.user).toEqual({ id: "p_123", label: "paradev" });
	});

	test("firecrawl_mcp takes the team and user from the token response", async () => {
		const identity = await probeIdentity(
			"firecrawl_mcp",
			connectorMethod(requireConnector("firecrawl_mcp")),
			"fco_test",
			undefined,
			{ access_token: "fco_test", team_id: "team_01", user_id: "user_01" },
		);

		expect(identity.account).toEqual({ id: "team_01", label: null });
		expect(identity.user).toEqual({ id: "user_01", label: null });
	});

	test("ahrefs_mcp keys on token_type, the one field a token response must carry", async () => {
		const identity = await probeIdentity(
			"ahrefs_mcp",
			connectorMethod(requireConnector("ahrefs_mcp")),
			"ahrefs_test",
			undefined,
			{ access_token: "ahrefs_test", token_type: "Bearer" },
		);

		expect(identity.account).toEqual({ id: "Bearer", label: null });
		expect(identity.user).toEqual({ id: "Bearer", label: null });
	});

	test("tavily_mcp keeps one account id for every Tavily grant, as its token response names no account", async () => {
		const tokenResponse = (accessToken: string) => ({
			access_token: accessToken,
			refresh_token: `${accessToken}-refresh`,
			token_type: "Bearer",
			expires_in: 86400,
			scope: "openid offline_access",
		});
		const method = connectorMethod(requireConnector("tavily_mcp"));

		const first = await probeIdentity(
			"tavily_mcp",
			method,
			"tavily-first",
			undefined,
			tokenResponse("tavily-first"),
		);
		const reconnect = await probeIdentity(
			"tavily_mcp",
			method,
			"tavily-second",
			undefined,
			tokenResponse("tavily-second"),
		);

		expect(first).toEqual({
			account: { id: "Bearer", label: null },
			user: { id: "Bearer", label: null },
		});
		expect(reconnect).toEqual(first);
	});

	test("stripe survives an account with no name", async () => {
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as { id?: number; method?: string })
				: {};
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? {
							structuredContent: {
								accounts: [{ stripe_context: "acct_1Bare", livemode: true }],
							},
						}
					: { protocolVersion: "2025-06-18" };
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: { "Content-Type": "application/json" },
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"stripe",
			connectorMethod(requireConnector("stripe")),
			"stripe-test",
		);

		expect(identity.account).toEqual({ id: "acct_1Bare", label: null });
		expect(identity.user).toEqual({ id: "acct_1Bare", label: null });
	});

	test("a result with no account id names the shape that came back", async () => {
		respond({ data: [{ account: "acct_1", secret: "s3cret" }] });
		await expect(
			probeIdentity(
				"granola_mcp",
				connectorMethod(requireConnector("granola_mcp")),
				"mcp-test",
			),
		).rejects.toThrow('{"data":[{"account":"string","secret":"string"}]}');
	});

	test("granola_mcp asks the authorization server's userinfo endpoint", async () => {
		const calls = respond({
			sub: "user_01",
			email: "h@tegon.ai",
			name: "Harshith",
		});

		const identity = await probeIdentity(
			"granola_mcp",
			connectorMethod(requireConnector("granola_mcp")),
			"mcp-test",
		);

		expect(calls).toEqual([
			{
				url: "https://mcp-auth.granola.ai/oauth2/userinfo",
				method: "POST",
				auth: "Bearer mcp-test",
			},
		]);
		expect(identity.account).toEqual({ id: "user_01", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "user_01", label: "Harshith" });
	});

	test("circleback_mcp reads the user behind the token", async () => {
		const calls = respond({ id: 42, email: "h@tegon.ai" });

		const identity = await probeIdentity(
			"circleback_mcp",
			connectorMethod(requireConnector("circleback_mcp")),
			"cb-test",
		);

		expect(calls).toEqual([
			{
				url: "https://circleback.ai/api/user",
				method: "GET",
				auth: "Bearer cb-test",
			},
		]);
		expect(identity.account).toEqual({ id: "42", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "42", label: "h@tegon.ai" });
	});

	test("vercel_mcp asks the authorization server's userinfo endpoint", async () => {
		const calls = respond({
			sub: "user_abc",
			email: "h@tegon.ai",
			preferred_username: "harshith",
		});

		const identity = await probeIdentity(
			"vercel_mcp",
			connectorMethod(requireConnector("vercel_mcp")),
			"vc-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.vercel.com/login/oauth/userinfo",
				method: "GET",
				auth: "Bearer vc-test",
			},
		]);
		expect(identity.account).toEqual({ id: "user_abc", label: "h@tegon.ai" });
		expect(identity.user).toEqual({ id: "user_abc", label: "harshith" });
	});

	test("resend_mcp reads the team behind the token from /me", async () => {
		const calls = respond({ object: "me", team_id: "team_abc" });

		const identity = await probeIdentity(
			"resend_mcp",
			connectorMethod(requireConnector("resend_mcp")),
			"re-test",
		);

		expect(calls).toEqual([
			{
				url: "https://api.resend.com/me",
				method: "GET",
				auth: "Bearer re-test",
			},
		]);
		expect(identity.account).toEqual({ id: "team_abc", label: null });
		expect(identity.user?.id).toBe("team_abc");
	});

	test("superhuman_mcp reads the default account wherever the server lists it", async () => {
		const calls: { method?: string; params?: { name?: string } }[] = [];
		globalThis.fetch = (async (_url: string, init: RequestInit) => {
			const body = init.body
				? (JSON.parse(String(init.body)) as {
						id?: number;
						method?: string;
						params?: { name?: string };
					})
				: {};
			calls.push({ method: body.method, params: body.params });
			if (init.method === "DELETE") return new Response(null, { status: 204 });
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result =
				body.method === "tools/call"
					? {
							content: [
								{
									type: "text",
									text: JSON.stringify({
										accounts: [
											{
												accountEmail: "personal@example.com",
												isPrimary: false,
												addedAt: "2026-09-01T00:00:00Z",
											},
											{
												accountEmail: "h@tegon.ai",
												isPrimary: true,
												addedAt: "2026-08-13T19:55:57Z",
											},
										],
									}),
								},
							],
						}
					: {
							protocolVersion: "2025-06-18",
							serverInfo: { name: "Superhuman Mail" },
						};
			return new Response(
				JSON.stringify({ jsonrpc: "2.0", id: body.id, result }),
				{
					status: 200,
					headers: {
						"Content-Type": "application/json",
						"mcp-session-id": "sess-sh",
					},
				},
			);
		}) as unknown as typeof fetch;

		const identity = await probeIdentity(
			"superhuman_mcp",
			connectorMethod(requireConnector("superhuman_mcp")),
			"sh-test",
		);

		expect(calls.map((c) => c.method ?? "[DELETE]")).toEqual([
			"initialize",
			"notifications/initialized",
			"tools/call",
			"[DELETE]",
		]);
		expect(calls[2]?.params?.name).toBe("list_accounts");
		expect(identity.account).toEqual({
			id: "h@tegon.ai",
			label: "h@tegon.ai",
		});
		expect(identity.user).toEqual({ id: "h@tegon.ai", label: null });
	});

	test("a url probe reports the status of a non-JSON error body", async () => {
		respond(null, {
			status: 502,
			body: "<html>Bad gateway</html>",
			contentType: "text/html",
		});

		await expect(
			probeIdentity(
				"circleback_mcp",
				connectorMethod(requireConnector("circleback_mcp")),
				"cb-test",
			),
		).rejects.toThrow(/502 <html>Bad gateway/);
	});

	test("a url-less probe without a token response fails loudly", async () => {
		await expect(
			probeIdentity(
				"notion_mcp",
				connectorMethod(requireConnector("notion_mcp")),
				"ntn-test",
			),
		).rejects.toThrow(/token response/);
	});

	test("a probe that returns no account id fails loudly", async () => {
		respond({ team: "Tegon" });
		await expect(
			probeIdentity(
				"slack",
				connectorMethod(requireConnector("slack")),
				"xoxp-test",
			),
		).rejects.toThrow(/returned nothing/);
	});
});

describe("registry invariants", () => {
	test("a user-scoped connector declares where its person id lives", () => {
		for (const slug of CONNECTOR_SLUGS) {
			const connector = getConnector(slug);
			if (!connector) throw new Error(`missing ${slug}`);
			for (const method of connector.methods)
				expect([slug, Boolean(method.identity.user)]).toEqual([
					slug,
					connector.scope === "user",
				]);
		}
	});
});

describe("authorization response issuer (RFC 9207)", () => {
	const discovered = (
		extra: Partial<ResolvedEndpoints> = {},
	): ResolvedEndpoints => ({
		authorizationEndpoint: "https://as.example.com/authorize",
		tokenEndpoint: "https://as.example.com/token",
		clientId: "cid",
		pkce: true,
		issuer: "https://as.example.com",
		...extra,
	});

	test("accepts the issuer that was discovered, ignoring a trailing slash", () => {
		expect(() =>
			assertRespondingIssuer("linear", discovered(), "https://as.example.com/"),
		).not.toThrow();
	});

	test("refuses a code minted by a different authorization server", () => {
		expect(() =>
			assertRespondingIssuer(
				"linear",
				discovered(),
				"https://evil.example.com",
			),
		).toThrow(IssuerMismatchError);
	});

	test("refuses a missing iss when the server said it sends one", () => {
		expect(() =>
			assertRespondingIssuer(
				"linear",
				discovered({ issuerParameterSupported: true }),
				null,
			),
		).toThrow(IssuerMismatchError);
	});

	test("allows a missing iss when the server never advertised it", () => {
		expect(() =>
			assertRespondingIssuer("linear", discovered(), null),
		).not.toThrow();
	});

	test("has nothing to check for a static client with no discovered issuer", () => {
		expect(() =>
			assertRespondingIssuer(
				"slack",
				discovered({ issuer: undefined }),
				"https://evil.example.com",
			),
		).not.toThrow();
	});
});

const APOLLO_SCOPES_SUPPORTED = [
	"read_user_profile",
	"app_scopes",
	"mcp_scope",
	"people_bulk_match",
	"organizations_bulk_enrich",
	"organizations_enrich",
	"people_match",
	"webhook_result_read",
	"mixed_people_api_search",
	"organizations_job_posting",
	"mixed_companies_search",
	"organizations_search",
	"contact_write",
	"contact_update",
	"contacts_search",
	"contact_read",
	"contacts_deduplicate",
	"contact_stages_list",
	"account_write",
	"account_update",
	"accounts_search",
	"account_stages_list",
	"context_center_read",
	"context_center_write",
	"emailer_campaigns_search",
	"emailer_campaigns_create",
	"emailer_campaigns_update",
	"emailer_campaigns_approve",
	"emailer_campaigns_add_contact_ids",
	"emailer_campaigns_remove_or_stop_contact_ids",
	"emailer_schedules_list",
	"emailer_messages_search",
	"emailer_messages_create",
	"emailer_messages_send_now",
	"emailer_messages_email_send_status",
	"emailer_messages_get_content",
	"emailer_campaigns_activity_feed",
	"report_sync",
	"agent_task",
	"deliverability_settings_read",
	"deliverability_settings_write",
	"deliverability_impact_read",
	"email_accounts_list",
	"custom_objects_write",
	"custom_objects_read",
	"custom_field_write",
	"opportunity_write",
	"opportunities_list",
	"opportunity_read",
	"tasks_create",
	"tasks_list",
	"email_account_purchase_list",
	"email_account_purchase_create",
	"domain_purchase_list",
	"domain_purchase_create",
	"domain_authentication_status",
	"waterfall_enrichments",
	"phone_call_write",
	"phone_call_update",
	"phone_call_search",
	"account_bulk_create",
	"contacts_bulk_create",
	"api_usage_stats_read",
	"credit_usage_stats_read",
	"credit_usage_history_read",
	"users_list",
	"custom_fields_list",
	"conversation_intelligence_search",
	"conversation_intelligence_show",
	"assistant_report_config_read",
	"assistant_report_config_write",
	"tags_list",
	"lists_create",
	"lists_update",
	"lists_add_entities",
	"lists_remove_entities",
	"website_visitor_domain_tracker_read",
	"website_visitor_domain_tracker_update",
	"website_visitor_domain_tracker_send_install_email",
	"website_visitor_domain_tracker_install_script",
	"website_visitors_read",
	"emailer_campaign_read",
	"offline_access",
	"ema_issuer:manage",
];

describe("authorizeUrl for a dynamic client", () => {
	const realFetch = globalThis.fetch;
	const realBrowser = process.env.BROWSER_API_URL;

	beforeEach(() => {
		process.env.BROWSER_API_URL = "https://api.test";
		const routes: Record<string, unknown> = {
			"https://mcp.granola.ai/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.granola.ai/mcp",
				authorization_servers: ["https://mcp-auth.granola.ai"],
			},
			"https://mcp-auth.granola.ai/.well-known/oauth-authorization-server": {
				issuer: "https://mcp-auth.granola.ai",
				authorization_endpoint: "https://mcp-auth.granola.ai/oauth2/authorize",
				token_endpoint: "https://mcp-auth.granola.ai/oauth2/token",
				code_challenge_methods_supported: ["S256"],
				client_id_metadata_document_supported: true,
			},
			"https://mcp.mail.superhuman.com/.well-known/oauth-protected-resource/mcp":
				{
					resource: "https://mcp.mail.superhuman.com/mcp",
					authorization_servers: ["https://mcp.auth.mail.superhuman.com"],
				},
			"https://mcp.auth.mail.superhuman.com/.well-known/oauth-authorization-server":
				{
					issuer: "https://mcp.auth.mail.superhuman.com",
					authorization_endpoint:
						"https://mcp.auth.mail.superhuman.com/oauth2/authorize",
					token_endpoint: "https://mcp.auth.mail.superhuman.com/oauth2/token",
					code_challenge_methods_supported: ["S256"],
					client_id_metadata_document_supported: true,
				},
			"https://mcp.launchdarkly.com/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.launchdarkly.com/mcp",
				authorization_servers: ["https://app.launchdarkly.com"],
				scopes_supported: [
					"reader",
					"writer",
					"observability",
					"offline_access",
				],
			},
			"https://app.launchdarkly.com/.well-known/oauth-authorization-server": {
				issuer: "https://app.launchdarkly.com",
				authorization_endpoint:
					"https://app.launchdarkly.com/trust/oauth/authorize",
				token_endpoint: "https://app.launchdarkly.com/trust/oauth/token",
				registration_endpoint:
					"https://app.launchdarkly.com/trust/oauth/register/dcr",
				grant_types_supported: [
					"authorization_code",
					"refresh_token",
					"client_credentials",
				],
				token_endpoint_auth_methods_supported: [
					"client_secret_basic",
					"client_secret_post",
					"none",
				],
				code_challenge_methods_supported: ["S256"],
				scopes_supported: [
					"reader",
					"writer",
					"observability",
					"offline_access",
				],
				client_id_metadata_document_supported: true,
			},
			"https://huggingface.co/.well-known/oauth-protected-resource/mcp": {
				resource: "https://huggingface.co/mcp",
				authorization_servers: ["https://huggingface.co"],
				scopes_supported: [
					"openid",
					"profile",
					"read-mcp",
					"read-repos",
					"contribute-repos",
					"write-repos",
					"jobs",
				],
			},
			"https://huggingface.co/.well-known/oauth-authorization-server": {
				issuer: "https://huggingface.co",
				authorization_endpoint: "https://huggingface.co/oauth/authorize",
				token_endpoint: "https://huggingface.co/oauth/token",
				registration_endpoint: "https://huggingface.co/oauth/register",
				code_challenge_methods_supported: ["S256"],
				token_endpoint_auth_methods_supported: [
					"client_secret_basic",
					"client_secret_post",
				],
				grant_types_supported: ["authorization_code", "refresh_token"],
				client_id_metadata_document_supported: true,
			},
			"https://mcp.amplitude.com/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.amplitude.com/mcp",
				authorization_servers: ["https://mcp.amplitude.com"],
				scopes_supported: ["all:read", "all:write"],
			},
			"https://mcp.amplitude.com/.well-known/oauth-authorization-server": {
				issuer: "https://mcp.amplitude.com",
				authorization_endpoint: "https://mcp.amplitude.com/authorize",
				token_endpoint: "https://mcp.amplitude.com/token",
				registration_endpoint: "https://mcp.amplitude.com/register",
				token_endpoint_auth_methods_supported: ["client_secret_post", "none"],
				code_challenge_methods_supported: ["S256"],
				scopes_supported: ["all:read", "all:write", "offline_access"],
				client_id_metadata_document_supported: true,
			},
			"https://mcp.resend.com/.well-known/oauth-protected-resource": {
				resource: "https://mcp.resend.com",
				authorization_servers: ["https://api.resend.com"],
			},
			"https://mcp.apollo.io/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.apollo.io/mcp",
				authorization_servers: ["https://mcp.apollo.io"],
			},
			"https://mcp.apollo.io/.well-known/oauth-authorization-server": {
				issuer: "https://mcp.apollo.io",
				authorization_endpoint:
					"https://mcp.apollo.io/mcp/oauth_metadata/redirect_to_authorize",
				token_endpoint: "https://mcp.apollo.io/api/v1/oauth/token",
				scopes_supported: APOLLO_SCOPES_SUPPORTED,
				code_challenge_methods_supported: ["S256"],
				client_id_metadata_document_supported: true,
			},
			"https://api.resend.com/.well-known/oauth-authorization-server": {
				issuer: "https://api.resend.com",
				authorization_endpoint: "https://api.resend.com/oauth/authorize",
				token_endpoint: "https://api.resend.com/oauth/token",
				code_challenge_methods_supported: ["S256"],
				client_id_metadata_document_supported: true,
			},
			"https://mcp.postman.com/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.postman.com/mcp",
				authorization_servers: ["https://mcp.postman.com"],
				bearer_methods_supported: ["header"],
			},
			"https://mcp.postman.com/.well-known/oauth-authorization-server": {
				issuer: "https://mcp.postman.com",
				authorization_endpoint: "https://mcp.postman.com/authorize",
				token_endpoint: "https://mcp.postman.com/token",
				registration_endpoint: "https://mcp.postman.com/register",
				grant_types_supported: [
					"authorization_code",
					"refresh_token",
					"urn:ietf:params:oauth:grant-type:jwt-bearer",
				],
				token_endpoint_auth_methods_supported: [
					"none",
					"client_secret_basic",
					"client_secret_post",
				],
				code_challenge_methods_supported: ["S256"],
				client_id_metadata_document_supported: true,
			},
			"https://mcp.clerk.com/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.clerk.com/mcp",
				authorization_servers: ["https://clerk.clerk.com"],
			},
			"https://clerk.clerk.com/.well-known/oauth-authorization-server": {
				issuer: "https://clerk.clerk.com",
				authorization_endpoint: "https://clerk.clerk.com/oauth/authorize",
				token_endpoint: "https://clerk.clerk.com/oauth/token",
				registration_endpoint: "https://clerk.clerk.com/oauth/register",
				code_challenge_methods_supported: ["S256"],
				authorization_response_iss_parameter_supported: true,
				client_id_metadata_document_supported: true,
			},
			"https://mcp.monday.com/.well-known/oauth-protected-resource/mcp": {
				resource: "https://mcp.monday.com/mcp",
				authorization_servers: ["https://auth.monday.com/mcp"],
				bearer_methods_supported: ["header"],
			},
			"https://mcp.railway.com/.well-known/oauth-protected-resource": {
				resource: "https://mcp.railway.com",
				authorization_servers: ["https://backboard.railway.com"],
				scopes_supported: ["workspace:member", "support:read", "support:write"],
				bearer_methods_supported: ["header"],
			},
			"https://backboard.railway.com/.well-known/oauth-authorization-server": {
				issuer: "https://backboard.railway.com",
				authorization_endpoint: "https://backboard.railway.com/oauth/auth",
				token_endpoint: "https://backboard.railway.com/oauth/token",
				registration_endpoint: "https://backboard.railway.com/oauth/register",
				grant_types_supported: ["authorization_code", "refresh_token"],
				token_endpoint_auth_methods_supported: [
					"client_secret_basic",
					"client_secret_post",
					"none",
				],
				code_challenge_methods_supported: ["S256"],
				authorization_response_iss_parameter_supported: true,
				client_id_metadata_document_supported: true,
			},
			"https://auth.monday.com/.well-known/oauth-authorization-server/mcp": {
				issuer: "https://auth.monday.com/mcp",
				authorization_endpoint: "https://auth.monday.com/oauth2/authorize",
				token_endpoint: "https://auth.monday.com/oauth_ms/oauth/token",
				registration_endpoint:
					"https://auth.monday.com/oauth_ms/oauth/register",
				grant_types_supported: [
					"authorization_code",
					"refresh_token",
					"urn:ietf:params:oauth:grant-type:jwt-bearer",
				],
				code_challenge_methods_supported: ["S256"],
				token_endpoint_auth_methods_supported: [
					"client_secret_post",
					"client_secret_basic",
					"none",
					"private_key_jwt",
				],
				authorization_response_iss_parameter_supported: true,
				client_id_metadata_document_supported: true,
			},
			"https://auth.monday.com/.well-known/oauth-authorization-server": {
				issuer: "https://auth.monday.com",
				authorization_endpoint: "https://auth.monday.com/oauth2/authorize",
				token_endpoint: "https://auth.monday.com/oauth_ms/oauth/token",
				scopes_supported: ["boards:read", "me:read"],
			},
		};
		globalThis.fetch = (async (input: string | URL) => {
			const route = routes[String(input)];
			if (route === undefined) return new Response("no route", { status: 404 });
			return new Response(JSON.stringify(route), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}) as typeof fetch;
	});

	afterEach(() => {
		globalThis.fetch = realFetch;
		if (realBrowser === undefined) delete process.env.BROWSER_API_URL;
		else process.env.BROWSER_API_URL = realBrowser;
	});

	test("granola_mcp names the resource and asks for its scopes", async () => {
		const url = await authorize("granola_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://mcp-auth.granola.ai/oauth2/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/granola_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.granola.ai/mcp");
		expect(url.searchParams.get("scope")).toBe(
			"mcp openid email profile offline_access",
		);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("huggingface_mcp uses the metadata document and asks for every scope its tools need", async () => {
		const url = await authorize("huggingface_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://huggingface.co/oauth/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/huggingface_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://huggingface.co/mcp");
		expect(url.searchParams.get("scope")).toBe(
			"openid profile read-mcp read-repos contribute-repos write-repos jobs",
		);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("superhuman_mcp names the resource and asks for the OIDC scopes", async () => {
		const url = await authorize("superhuman_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://mcp.auth.mail.superhuman.com/oauth2/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/superhuman_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe(
			"https://mcp.mail.superhuman.com/mcp",
		);
		expect(url.searchParams.get("scope")).toBe(
			"openid email profile offline_access",
		);
	});
	test("resend_mcp finds its metadata at the root well-known path", async () => {
		const url = await authorize("resend_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://api.resend.com/oauth/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/resend_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.resend.com");
		expect(url.searchParams.get("scope")).toBe("full_access");
	});

	test("amplitude_mcp uses the metadata document and asks for read, write and offline access", async () => {
		const url = await authorize("amplitude_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://mcp.amplitude.com/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/amplitude_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe(
			"https://mcp.amplitude.com/mcp",
		);
		expect(url.searchParams.get("scope")).toBe(
			"all:read all:write offline_access",
		);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("apollo_mcp asks for scopes Apollo lists, and none that the plugin leaves out", async () => {
		const url = await authorize("apollo_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://mcp.apollo.io/mcp/oauth_metadata/redirect_to_authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/apollo_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.apollo.io/mcp");
		const scopes = url.searchParams.get("scope")?.split(" ") ?? [];
		expect(scopes).toContain("read_user_profile");
		expect(scopes).toContain("offline_access");
		expect(
			scopes.filter((scope) => !APOLLO_SCOPES_SUPPORTED.includes(scope)),
		).toEqual([]);
		expect(
			scopes.filter((scope) =>
				/^(emailer_messages|assistant_report_config|context_center|conversation_intelligence|website_visitor)|_purchase_|_bulk_create$|^(agent_task|app_scopes|contacts_deduplicate|waterfall_enrichments)$|^emailer_campaigns_(create|update|approve)$/.test(
					scope,
				),
			),
		).toEqual([]);
	});

	test("launchdarkly_mcp uses the metadata document and asks for reader writer observability offline_access", async () => {
		const url = await authorize("launchdarkly_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://app.launchdarkly.com/trust/oauth/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/launchdarkly_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe(
			"https://mcp.launchdarkly.com/mcp",
		);
		expect(url.searchParams.get("scope")).toBe(
			"reader writer observability offline_access",
		);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("postman_mcp uses the metadata document and asks for no scope", async () => {
		const url = await authorize("postman_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://mcp.postman.com/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/postman_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe(
			"https://mcp.postman.com/mcp",
		);
		expect(url.searchParams.has("scope")).toBe(false);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("clerk_mcp uses the metadata document and leaves out email and support ticket scopes", async () => {
		const url = await authorize("clerk_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://clerk.clerk.com/oauth/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/clerk_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.clerk.com/mcp");
		expect(url.searchParams.get("scope")).toBe(
			"openid email offline_access user:org:read applications:read applications:manage application_logs:read users:read users:manage organizations:read application_domains:read application_domains:manage",
		);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("monday_mcp uses the MCP issuer under /mcp and asks for no scope", async () => {
		const url = await authorize("monday_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://auth.monday.com/oauth2/authorize",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/monday_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.monday.com/mcp");
		expect(url.searchParams.has("scope")).toBe(false);
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});

	test("railway_mcp asks for offline_access with the consent prompt Railway needs to issue a refresh token", async () => {
		const url = await authorize("railway_mcp");

		expect(`${url.origin}${url.pathname}`).toBe(
			"https://backboard.railway.com/oauth/auth",
		);
		expect(url.searchParams.get("client_id")).toBe(
			"https://api.test/api/connectors/railway_mcp/client-metadata",
		);
		expect(url.searchParams.get("resource")).toBe("https://mcp.railway.com");
		expect(url.searchParams.get("scope")).toBe(
			"openid email profile offline_access workspace:member",
		);
		expect(url.searchParams.get("prompt")).toBe("consent");
		expect(url.searchParams.get("code_challenge_method")).toBe("S256");
	});
});
