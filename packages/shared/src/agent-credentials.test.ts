import { describe, expect, test } from "bun:test";
import { agentCredentialToEnv } from "./agent-credentials";

describe("agentCredentialToEnv", () => {
	test("a Manual row puts nothing in the environment, for either agent", () => {
		for (const agent of ["claude", "codex"]) {
			expect(
				agentCredentialToEnv({
					agent,
					kind: "api_key",
					value: "",
					provider: "manual",
				}),
			).toEqual({});
		}
	});

	test("a Claude gateway key is the bearer variable against the gateway's Claude Code endpoint", () => {
		expect(
			agentCredentialToEnv({
				agent: "claude",
				kind: "api_key",
				value: "vck_1",
				provider: "gateway",
			}),
		).toEqual({
			ANTHROPIC_AUTH_TOKEN: "vck_1",
			ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh/claude-code",
		});
	});

	test("a Codex gateway key is the OpenAI key against the gateway's Codex endpoint", () => {
		expect(
			agentCredentialToEnv({
				agent: "codex",
				kind: "api_key",
				value: "vck_1",
				provider: "gateway",
			}),
		).toEqual({
			OPENAI_API_KEY: "vck_1",
			OPENAI_BASE_URL: "https://ai-gateway.vercel.sh/codex/v1",
		});
	});

	test("a plain Anthropic key keeps x-api-key semantics and its own base URL", () => {
		expect(
			agentCredentialToEnv({
				agent: "claude",
				kind: "api_key",
				value: "sk-ant-1",
				baseUrl: "https://proxy.example.com",
			}),
		).toEqual({
			ANTHROPIC_API_KEY: "sk-ant-1",
			ANTHROPIC_BASE_URL: "https://proxy.example.com",
		});
	});

	test("a ChatGPT sign-in is not an environment variable", () => {
		expect(
			agentCredentialToEnv({
				agent: "codex",
				kind: "subscription",
				value: "{}",
				provider: "chatgpt",
			}),
		).toEqual({});
	});

	test("an OpenCode API key is the key variable OpenCode Go and Zen read", () => {
		expect(
			agentCredentialToEnv({
				agent: "opencode",
				kind: "api_key",
				value: "oc_1",
			}),
		).toEqual({ OPENCODE_API_KEY: "oc_1" });
	});

	test("OpenCode takes no subscription or gateway credential", () => {
		expect(
			agentCredentialToEnv({
				agent: "opencode",
				kind: "subscription",
				value: "oc_1",
			}),
		).toEqual({});
		expect(
			agentCredentialToEnv({
				agent: "opencode",
				kind: "api_key",
				value: "oc_1",
				provider: "gateway",
			}),
		).toEqual({});
	});
});
