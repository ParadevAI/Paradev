import { describe, expect, test } from "bun:test";
import { SANDBOX_CREDENTIAL_PLACEHOLDER } from "@superset/shared/constants";
import { setTestEnv } from "../../../test/env";
import {
	CODEX_AUTH_PATH,
	CODEX_SYSTEM_CONFIG_PATH,
	deriveSandboxCredentials,
	gitAuthorFor,
	OPENCODE_CREDENTIAL_PLACEHOLDER,
	sandboxApiUrl,
} from "./credentials";

setTestEnv({ NEXT_PUBLIC_API_URL: undefined });

type Policy = {
	allow: Record<
		string,
		Array<{
			match?: unknown;
			transform: Array<{ headers: Record<string, string> }>;
		}>
	>;
};
const rules = (
	policy: Awaited<ReturnType<typeof deriveSandboxCredentials>>["networkPolicy"],
) => (policy as Policy).allow;

const swapOf = (header: string, placeholder: string, value: string) => ({
	match: {
		headers: [{ key: { exact: header }, value: { exact: placeholder } }],
	},
	transform: [{ headers: { [header]: value } }],
});

function restore(key: string, value: string | undefined): void {
	if (value === undefined) delete process.env[key];
	else process.env[key] = value;
}

const WORKSPACE_ID = "11111111-2222-4333-8444-555555555555";

const author = { name: "Ada", email: "ada@example.com" };

describe("deriveSandboxCredentials", () => {
	test("an environment's provider key is ignored: no rule, and it never reaches the box", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: { FOO: "bar", ANTHROPIC_API_KEY: "sk-app" },
			userAgentEnv: {},
			githubToken: null,
			gitAuthor: author,
		});
		expect(networkPolicy).toBe("allow-all");
		expect(managedEnv.ANTHROPIC_API_KEY).toBeUndefined();
		expect(managedEnv.FOO).toBe("bar");
	});

	test("a subscription sign-in is a bearer swap that fires only on the placeholder", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: { CLAUDE_CODE_OAUTH_TOKEN: "oat-mine" },
			githubToken: null,
			gitAuthor: author,
		});
		expect(rules(networkPolicy)["api.anthropic.com"]?.[0]).toEqual({
			match: {
				headers: [
					{
						key: { exact: "authorization" },
						value: { exact: `Bearer ${SANDBOX_CREDENTIAL_PLACEHOLDER}` },
					},
				],
			},
			transform: [{ headers: { authorization: "Bearer oat-mine" } }],
		});
		expect(rules(networkPolicy)["*"]).toEqual([]);
		expect(managedEnv.CLAUDE_CODE_OAUTH_TOKEN).toBe(
			SANDBOX_CREDENTIAL_PLACEHOLDER,
		);
		expect(JSON.stringify(managedEnv)).not.toContain("oat-mine");
	});

	test("a gateway key is a bearer swap on the gateway host, and no Anthropic key reaches the box", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: { ANTHROPIC_API_KEY: "sk-app" },
			userAgentEnv: {
				ANTHROPIC_AUTH_TOKEN: "vck_mine",
				ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh/claude-code",
			},
			githubToken: null,
			gitAuthor: author,
		});
		expect(
			rules(networkPolicy)["ai-gateway.vercel.sh"]?.[0]?.transform[0]?.headers,
		).toEqual({ authorization: "Bearer vck_mine" });
		expect(rules(networkPolicy)["api.anthropic.com"]).toBeUndefined();
		expect(managedEnv.ANTHROPIC_AUTH_TOKEN).toBe(
			SANDBOX_CREDENTIAL_PLACEHOLDER,
		);
		expect(managedEnv.ANTHROPIC_BASE_URL).toBe(
			"https://ai-gateway.vercel.sh/claude-code",
		);
		expect(managedEnv.ANTHROPIC_API_KEY).toBeUndefined();
		expect(JSON.stringify(managedEnv)).not.toContain("vck_mine");
	});

	test("a custom base URL moves the OpenAI swap to its host", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: {
				OPENAI_API_KEY: "sk-mine",
				OPENAI_BASE_URL: "https://ai-gateway.vercel.sh/codex/v1",
			},
			githubToken: null,
			gitAuthor: author,
		});
		expect(
			rules(networkPolicy)["ai-gateway.vercel.sh"]?.[0]?.transform[0]?.headers,
		).toEqual({ authorization: "Bearer sk-mine" });
		expect(rules(networkPolicy)["api.openai.com"]).toBeUndefined();
		expect(managedEnv.OPENAI_API_KEY).toBe(SANDBOX_CREDENTIAL_PLACEHOLDER);
		expect(managedEnv.OPENAI_BASE_URL).toBe(
			"https://ai-gateway.vercel.sh/codex/v1",
		);
	});

	test("an OpenCode key is swapped in every header OpenCode's model formats send, and never reaches the box", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: { OPENCODE_API_KEY: "oc-mine" },
			githubToken: null,
			gitAuthor: author,
		});
		expect(rules(networkPolicy)["opencode.ai"]).toEqual([
			swapOf(
				"authorization",
				`Bearer ${OPENCODE_CREDENTIAL_PLACEHOLDER}`,
				"Bearer oc-mine",
			),
			swapOf("x-api-key", OPENCODE_CREDENTIAL_PLACEHOLDER, "oc-mine"),
			swapOf("x-goog-api-key", OPENCODE_CREDENTIAL_PLACEHOLDER, "oc-mine"),
		]);
		expect(rules(networkPolicy)["*"]).toEqual([]);
		expect(managedEnv.OPENCODE_API_KEY).toBe(OPENCODE_CREDENTIAL_PLACEHOLDER);
		expect(JSON.stringify(managedEnv)).not.toContain("oc-mine");
	});

	test("a Claude endpoint on opencode.ai keeps its own key beside an OpenCode key", async () => {
		const { networkPolicy } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: {
				ANTHROPIC_API_KEY: "zen-claude",
				ANTHROPIC_BASE_URL: "https://opencode.ai/zen",
				OPENCODE_API_KEY: "oc-mine",
			},
			githubToken: null,
			gitAuthor: author,
		});
		const opencodeHost = rules(networkPolicy)["opencode.ai"];
		expect(opencodeHost).toContainEqual(
			swapOf("x-api-key", SANDBOX_CREDENTIAL_PLACEHOLDER, "zen-claude"),
		);
		expect(opencodeHost).toContainEqual(
			swapOf("x-api-key", OPENCODE_CREDENTIAL_PLACEHOLDER, "oc-mine"),
		);
	});

	test("an environment's OpenCode key is ignored: only the person's sign-in reaches the box", async () => {
		const { managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: { OPENCODE_API_KEY: "oc-app" },
			userAgentEnv: {},
			githubToken: null,
			gitAuthor: author,
		});
		expect(managedEnv.OPENCODE_API_KEY).toBeUndefined();
	});

	test("the GitHub installation token is a rule for git and the API, never a value on the box", async () => {
		const { networkPolicy, managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: {},
			githubToken: "ghs_token",
			gitAuthor: author,
		});
		const basic = Buffer.from("x-access-token:ghs_token").toString("base64");
		expect(
			rules(networkPolicy)["github.com"]?.[0]?.transform[0]?.headers,
		).toEqual({ Authorization: `Basic ${basic}` });
		expect(
			rules(networkPolicy)["api.github.com"]?.[0]?.transform[0]?.headers,
		).toEqual({ Authorization: "Bearer ghs_token" });
		expect(
			rules(networkPolicy)["uploads.github.com"]?.[0]?.transform[0]?.headers,
		).toEqual({ Authorization: "Bearer ghs_token" });
		expect(managedEnv.GH_TOKEN).toBe(SANDBOX_CREDENTIAL_PLACEHOLDER);
		expect(JSON.stringify(managedEnv)).not.toContain("ghs_token");
	});

	test("the relay gets the same workspace credential as the API", async () => {
		const saved = {
			api: process.env.NEXT_PUBLIC_API_URL,
			relay: process.env.RELAY_URL,
		};
		process.env.NEXT_PUBLIC_API_URL = "https://api.example.com";
		process.env.RELAY_URL = "https://relay.example.com";
		try {
			const { networkPolicy } = await deriveSandboxCredentials({
				workspaceId: WORKSPACE_ID,
				environmentEnv: {},
				userAgentEnv: {},
				githubToken: null,
				gitAuthor: author,
			});
			const allow = rules(networkPolicy);
			expect(allow["relay.example.com"]).toEqual(allow["api.example.com"]);
			expect(
				allow["relay.example.com"]?.[0]?.transform[0]?.headers[
					"x-superset-sandbox-credential"
				],
			).toStartWith(`${WORKSPACE_ID}.`);
		} finally {
			restore("NEXT_PUBLIC_API_URL", saved.api);
			restore("RELAY_URL", saved.relay);
		}
	});

	test("a localhost relay gets no rule", async () => {
		const saved = {
			api: process.env.NEXT_PUBLIC_API_URL,
			relay: process.env.RELAY_URL,
		};
		process.env.NEXT_PUBLIC_API_URL = "https://api.example.com";
		process.env.RELAY_URL = "http://localhost:3013";
		try {
			const { networkPolicy } = await deriveSandboxCredentials({
				workspaceId: WORKSPACE_ID,
				environmentEnv: {},
				userAgentEnv: {},
				githubToken: null,
				gitAuthor: author,
			});
			const allow = rules(networkPolicy);
			expect(allow["api.example.com"]).toBeDefined();
			expect(
				Object.keys(allow).filter((host) => host.includes("localhost")),
			).toEqual([]);
		} finally {
			restore("NEXT_PUBLIC_API_URL", saved.api);
			restore("RELAY_URL", saved.relay);
		}
	});

	test("SANDBOX_API_URL moves the box's API and its credential off NEXT_PUBLIC_API_URL", async () => {
		const saved = {
			api: process.env.NEXT_PUBLIC_API_URL,
			box: process.env.SANDBOX_API_URL,
		};
		process.env.NEXT_PUBLIC_API_URL = "http://localhost:3001";
		process.env.SANDBOX_API_URL = "https://dev-api.example.com";
		try {
			const { networkPolicy } = await deriveSandboxCredentials({
				workspaceId: WORKSPACE_ID,
				environmentEnv: {},
				userAgentEnv: {},
				githubToken: null,
				gitAuthor: author,
			});
			const allow = rules(networkPolicy);
			expect(sandboxApiUrl()).toBe("https://dev-api.example.com");
			expect(allow["localhost:3001"]).toBeUndefined();
			expect(
				allow["dev-api.example.com"]?.[0]?.transform[0]?.headers[
					"x-superset-sandbox-credential"
				],
			).toStartWith(`${WORKSPACE_ID}.`);
		} finally {
			restore("NEXT_PUBLIC_API_URL", saved.api);
			restore("SANDBOX_API_URL", saved.box);
		}
	});

	test("brokered names in the environment's variables never reach the box", async () => {
		const { managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {
				GH_TOKEN: "leaked",
				OPENAI_API_KEY: "sk-openai",
				OPENAI_BASE_URL: "https://proxy.example",
			},
			userAgentEnv: {},
			githubToken: null,
			gitAuthor: author,
		});
		expect(managedEnv.GH_TOKEN).toBeUndefined();
		expect(managedEnv.OPENAI_API_KEY).toBeUndefined();
		expect(managedEnv.OPENAI_BASE_URL).toBe("https://proxy.example");
	});

	test("commits on the box are by the given author", async () => {
		const { managedEnv } = await deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: { GIT_AUTHOR_NAME: "someone else" },
			userAgentEnv: {},
			githubToken: null,
			gitAuthor: author,
		});
		expect(managedEnv.GIT_AUTHOR_NAME).toBe("Ada");
		expect(managedEnv.GIT_COMMITTER_EMAIL).toBe("ada@example.com");
	});
});

describe("gitAuthorFor", () => {
	test("a connected GitHub account commits under its no-reply address", () => {
		expect(
			gitAuthorFor({
				github: { id: "583231", login: "octocat", name: "The Octocat" },
				user: { name: "Ada", email: "ada@example.com" },
			}),
		).toEqual({
			name: "The Octocat",
			email: "583231+octocat@users.noreply.github.com",
		});
	});

	test("a GitHub account without a display name uses its login", () => {
		expect(
			gitAuthorFor({
				github: { id: "1", login: "octocat", name: null },
				user: { name: "Ada", email: "ada@example.com" },
			}).name,
		).toBe("octocat");
	});

	test("without a connected account, the Paradev account's name and email", () => {
		expect(
			gitAuthorFor({
				github: null,
				user: { name: "Ada", email: "ada@example.com" },
			}),
		).toEqual({ name: "Ada", email: "ada@example.com" });
	});
});

describe("deriveSandboxCredentials for Codex", () => {
	const chatgpt = {
		accessToken: "chatgpt-access",
		accountId: "acct-1",
		identity: {
			email: "ada@example.com",
			planType: "plus",
			userId: "user-1",
			accountId: "acct-1",
		},
	};
	const derive = (
		inputs: Partial<Parameters<typeof deriveSandboxCredentials>[0]>,
	) =>
		deriveSandboxCredentials({
			workspaceId: WORKSPACE_ID,
			environmentEnv: {},
			userAgentEnv: {},
			githubToken: null,
			gitAuthor: author,
			...inputs,
		});
	const file = (
		result: Awaited<ReturnType<typeof deriveSandboxCredentials>>,
		path: string,
	) => result.files.find((entry) => entry.path === path)?.content;
	const codexConfig = (
		result: Awaited<ReturnType<typeof deriveSandboxCredentials>>,
	) =>
		Bun.TOML.parse(file(result, CODEX_SYSTEM_CONFIG_PATH) ?? "") as {
			model_provider: string;
			model_providers: Record<string, Record<string, unknown>>;
		};

	test("a ChatGPT sign-in is a bearer swap on chatgpt.com and a login file of placeholders", async () => {
		const result = await derive({ codexChatgpt: chatgpt });
		expect(
			rules(result.networkPolicy)["chatgpt.com"]?.[0]?.transform[0]?.headers,
		).toEqual({ authorization: "Bearer chatgpt-access" });
		const auth = JSON.parse(file(result, CODEX_AUTH_PATH) ?? "{}");
		expect(auth.auth_mode).toBe("chatgpt");
		expect(auth.tokens.access_token).toBe(SANDBOX_CREDENTIAL_PLACEHOLDER);
		expect(auth.tokens.refresh_token).toBe(SANDBOX_CREDENTIAL_PLACEHOLDER);
		expect(auth.tokens.account_id).toBe("acct-1");
		const claims = JSON.parse(
			Buffer.from(auth.tokens.id_token.split(".")[1], "base64url").toString(),
		);
		expect(claims["https://api.openai.com/auth"].chatgpt_plan_type).toBe(
			"plus",
		);
		expect(JSON.stringify(result.files)).not.toContain("chatgpt-access");
		expect(file(result, CODEX_SYSTEM_CONFIG_PATH)).toContain(
			"supports_websockets = false",
		);
	});

	test("an OpenAI key rewrites the login file, so a box once signed in with ChatGPT follows the switch", async () => {
		const result = await derive({
			userAgentEnv: { OPENAI_API_KEY: "sk-mine" },
		});
		expect(JSON.parse(file(result, CODEX_AUTH_PATH) ?? "{}")).toEqual({
			auth_mode: "apikey",
			OPENAI_API_KEY: SANDBOX_CREDENTIAL_PLACEHOLDER,
		});
	});

	test("an OpenAI key gets the API endpoint without WebSockets, keyed by the placeholder variable", async () => {
		const result = await derive({
			userAgentEnv: { OPENAI_API_KEY: "sk-mine" },
		});
		const config = codexConfig(result);
		expect(config.model_provider).toBe("openai-api-key");
		expect(config.model_providers["openai-api-key"]).toMatchObject({
			base_url: "https://api.openai.com/v1",
			wire_api: "responses",
			env_key: "OPENAI_API_KEY",
			supports_websockets: false,
		});
		expect(JSON.stringify(result.files)).not.toContain("sk-mine");
	});

	test("an OpenAI key with a base URL points the provider at that URL", async () => {
		const result = await derive({
			userAgentEnv: {
				OPENAI_API_KEY: "sk-mine",
				OPENAI_BASE_URL: "https://ai-gateway.vercel.sh/v1",
			},
		});
		expect(codexConfig(result).model_providers["openai-api-key"]).toMatchObject(
			{
				base_url: "https://ai-gateway.vercel.sh/v1",
				supports_websockets: false,
			},
		);
	});

	test("a ChatGPT sign-in keeps the ChatGPT provider even beside an OpenAI key", async () => {
		const result = await derive({
			codexChatgpt: chatgpt,
			userAgentEnv: { OPENAI_API_KEY: "sk-mine" },
		});
		const config = codexConfig(result);
		expect(config.model_provider).toBe("chatgpt");
		expect(Object.keys(config.model_providers)).toEqual(["chatgpt"]);
		expect(config.model_providers.chatgpt).toMatchObject({
			base_url: "https://chatgpt.com/backend-api/codex",
			requires_openai_auth: true,
			supports_websockets: false,
		});
	});

	test("an environment's Codex token is ignored like any provider credential", async () => {
		const result = await derive({
			environmentEnv: { CODEX_ACCESS_TOKEN: "at-app", CODEX_API_KEY: "k" },
		});
		expect(result.managedEnv.CODEX_ACCESS_TOKEN).toBeUndefined();
		expect(result.managedEnv.CODEX_API_KEY).toBeUndefined();
		expect(file(result, CODEX_AUTH_PATH)).toBeUndefined();
	});
});
