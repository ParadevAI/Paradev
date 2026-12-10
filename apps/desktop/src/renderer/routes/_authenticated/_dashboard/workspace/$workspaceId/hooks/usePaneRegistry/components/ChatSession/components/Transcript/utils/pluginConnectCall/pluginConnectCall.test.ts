import { describe, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { pluginConnectCall } from "./pluginConnectCall";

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
