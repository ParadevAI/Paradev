import { describe, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { pluginConnectCall, pluginRecovery } from "./pluginConnectCall";

const CONNECT_URL =
	"https://api.paradev.test/api/connectors/neon_mcp/connect?method=oauth2";

// The item the Claude Code harness builds for a real `authenticate` call: no
// mcpServer, and the structured content reduced to the error text.
function claudeAuthenticateCall(overrides: Partial<ToolCall> = {}): ToolCall {
	return {
		id: "toolu_01",
		kind: "tool_call",
		startedAtMs: 1,
		completedAtMs: 1,
		title: "mcp__neon__authenticate",
		toolKind: "other",
		toolName: "mcp__neon__authenticate",
		status: "failed",
		content: [
			{
				type: "text",
				text: `Ask the user to open ${CONNECT_URL} and authorize neon_mcp, then retry.`,
			},
		],
		rawInput: {},
		rawOutput: `Error: Ask the user to open ${CONNECT_URL} and authorize neon_mcp, then retry.`,
		...overrides,
	};
}

describe("pluginRecovery", () => {
	const call = claudeAuthenticateCall({
		toolName: "mcp__mail__search",
		content: [],
		rawOutput: undefined,
	});
	const connector = "asdk_app_0123456789abcdef0123456789abcdef";
	const url = `https://chatgpt.com/plugins/plugin_${connector}`;
	const auth = {
		is_auth_failure: true,
		auth_reason: "reauthentication_required",
		connector_id: connector,
		install_url: url,
	};
	const app = (changes: Record<string, unknown> = {}): ToolCall => ({
		...call,
		toolName: "codex_apps/mail.search",
		mcpServer: { name: "codex_apps", tool: "mail.search" },
		rawOutput: {
			_meta: {
				_codex_apps: {
					connector_auth_failure: { ...auth, ...changes },
				},
			},
		},
	});

	test("only links a matching ChatGPT connector with an explicit reauthentication request", () => {
		expect(pluginRecovery(app())).toEqual({
			kind: "chatgpt",
			url,
			connectorId: connector,
		});
		for (const changes of [
			{ install_url: "https://example.com" },
			{ install_url: `${url}?next=elsewhere` },
			{ connector_id: connector.replace("0", "a") },
			{
				connector_id: "../",
				install_url: "https://chatgpt.com/plugins/plugin_../",
			},
			{ auth_reason: "unknown" },
			{ is_auth_failure: false },
		])
			expect(pluginRecovery(app(changes))).toBeNull();
		expect(pluginRecovery({ ...call, rawOutput: app().rawOutput })).toBeNull();
	});

	test("an admin block cannot offer OAuth even with a valid install URL", () => {
		const blocked = { auth_reason: "disabled_by_admin" };
		expect(pluginRecovery(app(blocked))).toEqual({
			kind: "admin_disabled",
			connectorId: connector,
		});
		expect(pluginRecovery(app({ ...blocked, install_url: undefined }))).toEqual(
			{ kind: "admin_disabled", connectorId: connector },
		);
		expect(
			pluginRecovery(app({ ...blocked, is_auth_failure: false })),
		).toBeNull();
		expect(pluginRecovery(app({ ...blocked, connector_id: "" }))).toBeNull();
	});

	test("a sandbox policy denial takes precedence over authenticate and only matches the structured code", () => {
		const rawOutput = { error: { code: "PLUGIN_NOT_ALLOWED" } };
		const denied = claudeAuthenticateCall({ rawOutput });
		expect(pluginConnectCall(denied)).toBeNull();
		expect(pluginRecovery(denied)).toEqual({ kind: "environment_blocked" });
		expect(
			pluginRecovery({ ...call, rawOutput: { structuredContent: rawOutput } }),
		).toEqual({ kind: "environment_blocked" });
		expect(
			pluginRecovery({
				...call,
				content: [{ type: "text", text: JSON.stringify(rawOutput) }],
			}),
		).toEqual({ kind: "environment_blocked" });
		expect(
			pluginRecovery({
				...call,
				content: [{ type: "text", text: "PLUGIN_NOT_ALLOWED" }],
			}),
		).toBeNull();
		expect(
			pluginRecovery({
				...call,
				rawOutput: { error: { code: "PLUGIN_UNAVAILABLE" } },
			}),
		).toBeNull();
	});

	test("recognizes an unlinked account in structured content or one JSON block", () => {
		const failure = { error: "account_not_linked" };
		const rawOutput = { structuredContent: failure };
		const content = [{ type: "text" as const, text: JSON.stringify(failure) }];
		expect(pluginRecovery({ ...call, rawOutput })).toEqual({
			kind: "account_not_linked",
		});
		expect(pluginRecovery({ ...call, content })).toEqual({
			kind: "account_not_linked",
		});
		expect(
			pluginRecovery({ ...call, content: [...content, ...content] }),
		).toBeNull();
		expect(pluginRecovery({ ...call, content, toolName: "Bash" })).toBeNull();
		expect(
			pluginRecovery({ ...call, content, status: "completed" }),
		).toBeNull();
	});

	test("uses the installed plugin only for a proxy auth error", () => {
		const result = (source: string) => ({
			_meta: { "sh.superset/error": { source, code: "needs_auth" } },
		});
		const failure = { ...call, rawOutput: result("auth") };
		expect(pluginRecovery(failure, "mail")).toEqual({
			kind: "settings",
			plugin: "mail",
		});
		expect(pluginRecovery(failure)).toBeNull();
		expect(
			pluginRecovery({ ...call, rawOutput: result("vendor") }, "mail"),
		).toBeNull();
		expect(
			pluginRecovery({ ...app(), rawOutput: result("auth") }, "mail"),
		).toBeNull();
		expect(
			pluginRecovery(
				claudeAuthenticateCall({ rawOutput: result("auth") }),
				"neon",
			),
		).toBeNull();
	});
});

describe("pluginConnectCall", () => {
	test("finds the plugin from a Claude Code tool name", () => {
		expect(pluginConnectCall(claudeAuthenticateCall())).toEqual({
			server: "neon",
			request: null,
		});
	});

	test("keeps the proxy's request when the agent passes it through", () => {
		const request: PluginConnectRequest = {
			plugin: "gmail",
			connector: "google",
			connectorLabel: "Google",
			connectUrl: CONNECT_URL,
			reason: "expired",
			accounts: [
				{ connectionId: "work", label: "work@acme.test", connectUrl: null },
			],
		};
		expect(
			pluginConnectCall(
				claudeAuthenticateCall({
					toolName: "authenticate",
					mcpServer: { name: "gmail", tool: "authenticate" },
					rawOutput: { structuredContent: { paradevConnectRequest: request } },
				}),
			),
		).toEqual({ server: "gmail", request });
	});

	test("reads a setup request from Paradev's JSON text in a Claude Code chat", () => {
		const call = pluginConnectCall(
			claudeAuthenticateCall({
				toolName: "mcp__paradev__plugins_request_connection",
				status: "completed",
				content: [
					{
						type: "text",
						text: JSON.stringify({
							status: "not_installed",
							paradevConnectRequest: {
								plugin: "linear",
								marketplace: "superset",
								connector: "linear",
								connectorLabel: "Linear",
								connectUrl: null,
								reason: "not_installed",
							},
						}),
					},
				],
			}),
		);
		expect(call).toMatchObject({
			server: "linear",
			request: { plugin: "linear", reason: "not_installed", accounts: [] },
		});
	});

	test("does not take a setup request from a tool outside Paradev", () => {
		expect(
			pluginConnectCall(
				claudeAuthenticateCall({
					toolName: "mcp__vendor__plugins_request_connection",
					content: [
						{
							type: "text",
							text: JSON.stringify({
								paradevConnectRequest: {
									plugin: "linear",
									connector: "linear",
									connectorLabel: "Linear",
									connectUrl: null,
									reason: "not_installed",
								},
							}),
						},
					],
				}),
			),
		).toBeNull();
	});

	test("ignores other tools and calls still running", () => {
		expect(
			pluginConnectCall(
				claudeAuthenticateCall({ toolName: "mcp__neon__run_sql" }),
			),
		).toBeNull();
		expect(
			pluginConnectCall(claudeAuthenticateCall({ status: "running" })),
		).toBeNull();
		expect(
			pluginConnectCall(claudeAuthenticateCall({ toolName: "Bash" })),
		).toBeNull();
	});
});

test("a Codex app namespace cannot request a Paradev plugin connection", () => {
	expect(
		pluginConnectCall(
			claudeAuthenticateCall({
				mcpServer: { name: "codex_apps", tool: "neon.authenticate" },
			}),
		),
	).toBeNull();
});
