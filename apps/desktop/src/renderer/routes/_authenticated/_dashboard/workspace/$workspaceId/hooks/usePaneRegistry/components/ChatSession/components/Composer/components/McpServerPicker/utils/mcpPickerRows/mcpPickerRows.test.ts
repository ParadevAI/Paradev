import { describe, expect, it } from "bun:test";
import type { McpServerEntry } from "@superset/shared/mcp-servers";
import { SUPERSET_API_URL } from "@superset/shared/plugins";
import type { McpPickerPlugin } from "../../../../utils/mcpPickerPlugins";
import { mcpPickerRows } from "./mcpPickerRows";

function server(overrides: Partial<McpServerEntry>): McpServerEntry {
	return {
		name: "docs",
		agent: "claude",
		scope: "user",
		transport: "http",
		configPath: "/home/.claude.json",
		state: "available",
		...overrides,
	};
}

function linear(overrides: Partial<McpPickerPlugin>): McpPickerPlugin {
	return {
		name: "linear",
		marketplace: "superset",
		displayName: "Linear",
		servers: ["linear"],
		urls: [],
		connector: "linear",
		connected: false,
		installed: false,
		...overrides,
	};
}

describe("mcpPickerRows", () => {
	it("puts usable servers first, then plugin setup, then unusable ones", () => {
		const rows = mcpPickerRows(
			[
				server({ name: "zed", state: "disabled" }),
				server({ name: "codex-only", agent: "codex", state: "other-agent" }),
				server({ name: "docs" }),
			],
			[linear({})],
			"",
		);

		expect(
			rows.map((row) => [
				row.name,
				row.kind,
				row.kind === "action" ? row.action : null,
			]),
		).toEqual([
			["docs", "available", null],
			["linear", "action", "connect"],
			["codex-only", "unavailable", null],
			["zed", "unavailable", null],
		]);
	});

	it("asks for an account only when a configured server belongs to an installed plugin", () => {
		const configured = [server({ name: "linear" })];

		expect(
			mcpPickerRows(configured, [linear({ installed: true })], "")[0]?.kind,
		).toBe("action");
		expect(mcpPickerRows(configured, [linear({})], "")[0]?.kind).toBe(
			"available",
		);
	});

	it("knows a server under any name by the plugin proxy URL it points at", () => {
		const rows = mcpPickerRows(
			[
				server({
					name: "my-linear",
					url: `${SUPERSET_API_URL}/mcp/plugins/superset/linear`,
				}),
			],
			[linear({ installed: true })],
			"",
		);

		expect(rows.map((row) => [row.name, row.kind])).toEqual([
			["my-linear", "action"],
		]);
	});

	it("tells same-named plugins apart by the marketplace in the proxy URL", () => {
		const marketplace = "organization-aaaaaaaa-1111";
		const rows = mcpPickerRows(
			[
				server({
					name: "linear",
					url: `${SUPERSET_API_URL}/mcp/plugins/${marketplace}/linear`,
				}),
			],
			[
				linear({}),
				linear({
					marketplace,
					displayName: "Acme Linear",
					installed: true,
					connected: true,
				}),
			],
			"",
		);

		expect(
			rows.map((row) => [row.plugin?.displayName, row.kind, row.server?.name]),
		).toEqual([
			["Acme Linear", "available", "linear"],
			["Linear", "action", undefined],
		]);
	});

	it("shows an installed local plugin under its configured alias only once", () => {
		const beeper: McpPickerPlugin = {
			name: "beeper",
			marketplace: "superset",
			displayName: "Beeper",
			servers: ["beeper"],
			urls: ["http://localhost:23373/v0/mcp"],
			connector: null,
			connected: false,
			installed: true,
		};
		const rows = mcpPickerRows(
			[server({ name: "personal", url: "http://localhost:23373/v0/mcp/" })],
			[beeper],
			"beeper",
		);
		expect(rows.map((row) => [row.name, row.kind])).toEqual([
			["personal", "available"],
		]);
	});

	it("offers Install, then says the server arrives with the next session", () => {
		const exa = linear({ name: "exa", servers: ["exa"], connector: null });

		expect(mcpPickerRows([], [exa], "")[0]).toMatchObject({
			kind: "action",
			action: "install",
		});
		expect(
			mcpPickerRows([], [{ ...exa, installed: true }], "")[0],
		).toMatchObject({ kind: "unavailable", reason: "next-session" });
	});

	it("searches names, plugin names, agents, and scopes", () => {
		const rows = mcpPickerRows(
			[server({ name: "docs" })],
			[linear({ servers: ["lin"], connected: true, installed: true })],
			"LINEAR",
		);
		expect(rows.map((row) => row.name)).toEqual(["lin"]);
	});
});
