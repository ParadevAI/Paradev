import { describe, expect, test } from "bun:test";
import type { ToolCall } from "@superset/chat/protocol";
import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { pluginConnectRequest } from "./pluginConnectRequest";

const CONNECT_URL =
	"https://api.paradev.test/api/connectors/linear/connect?method=oauth2";

function authenticateCall(overrides: Partial<ToolCall> = {}): ToolCall {
	return {
		id: "tool-1",
		kind: "tool_call",
		startedAtMs: 0,
		title: "mcp__linear__authenticate",
		toolKind: "other",
		toolName: "mcp__linear__authenticate",
		status: "failed",
		content: [
			{
				type: "text",
				text: `Ask the user to open ${CONNECT_URL} and authorize linear, then retry.`,
			},
		],
		mcpServer: { name: "linear", tool: "authenticate" },
		...overrides,
	};
}

describe("pluginConnectRequest", () => {
	test("reads the structured request the proxy returns", () => {
		const request: PluginConnectRequest = {
			plugin: "gmail",
			connector: "google",
			connectorLabel: "Google",
			connectUrl: CONNECT_URL,
			reason: "expired",
			accounts: [{ label: "work@acme.test", connectUrl: CONNECT_URL }],
		};

		expect(
			pluginConnectRequest(
				authenticateCall({
					rawOutput: {
						structuredContent: { paradevConnectRequest: request },
					},
				}),
			),
		).toEqual(request);
	});

	test("falls back to the authenticate text when no structured result came through", () => {
		expect(pluginConnectRequest(authenticateCall())).toMatchObject({
			plugin: "linear",
			connector: "linear",
			connectorLabel: "Linear",
			connectUrl: CONNECT_URL,
			reason: "not_connected",
		});
	});

	test("ignores other tools and calls still running", () => {
		expect(
			pluginConnectRequest(
				authenticateCall({
					mcpServer: { name: "linear", tool: "list_issues" },
				}),
			),
		).toBeNull();
		expect(
			pluginConnectRequest(authenticateCall({ status: "running" })),
		).toBeNull();
	});
});
