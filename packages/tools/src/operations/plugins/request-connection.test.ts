import { describe, expect, test } from "bun:test";
import { readPluginConnectRequest } from "@superset/shared/plugins/connect-request";
import type { ToolContext } from "../../context";
import type { CatalogRow } from "./catalog";
import { pluginsRequestConnection } from "./request-connection";

function context(rows: Partial<CatalogRow>[]): ToolContext {
	return {
		organizationId: "org-1",
		api: { plugins: { list: { query: async () => rows } } },
	} as unknown as ToolContext;
}

const LINEAR: Partial<CatalogRow> = {
	name: "linear",
	displayName: "Linear",
	marketplace: "superset",
	connector: "linear",
	installed: false,
	enabled: false,
	connections: [],
};

describe("plugins_request_connection", () => {
	test("returns a connect request the chat renders as a card", async () => {
		const output = await pluginsRequestConnection.run(
			pluginsRequestConnection.input.parse({ plugin: "linear" }),
			context([LINEAR]),
		);

		expect(readPluginConnectRequest(output)).toMatchObject({
			plugin: "linear",
			marketplace: "superset",
			connector: "linear",
			connectorLabel: "Linear",
			reason: "not_installed",
		});
	});

	test("asks for nothing when the plugin is ready", async () => {
		const output = await pluginsRequestConnection.run(
			pluginsRequestConnection.input.parse({ plugin: "linear" }),
			context([
				{
					...LINEAR,
					installed: true,
					enabled: true,
					connections: [{ id: "c1" }] as CatalogRow["connections"],
				},
			]),
		);

		expect(readPluginConnectRequest(output)).toBeNull();
		expect(output).toMatchObject({
			status: "ready",
			plugin: "linear",
			displayName: "Linear",
		});
	});
});
