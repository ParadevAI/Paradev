import { expect, test } from "bun:test";
import { pluginForMcpServer } from "./pluginForMcpServer";

const LINEAR = { name: "linear" };
const CALENDAR = { name: "google-calendar" };

test("a server with a plugin's name gets that plugin in any harness", () => {
	expect(pluginForMcpServer([LINEAR], "linear", "claude-acp")).toBe(LINEAR);
	expect(pluginForMcpServer([LINEAR], "linear", "pdev-acp")).toBe(LINEAR);
	expect(pluginForMcpServer([LINEAR], "linear", undefined)).toBe(LINEAR);
});

test("a pdev server name with `_` gets the plugin with `-`", () => {
	expect(pluginForMcpServer([CALENDAR], "google_calendar", "pdev-acp")).toBe(
		CALENDAR,
	);
});

test("outside pdev a server with `_` is not the plugin with `-`", () => {
	expect(
		pluginForMcpServer([CALENDAR], "google_calendar", "claude-acp"),
	).toBeUndefined();
	expect(
		pluginForMcpServer([CALENDAR], "google_calendar", undefined),
	).toBeUndefined();
});

test("a server no plugin matches gets none", () => {
	expect(pluginForMcpServer([LINEAR], "axiom", "pdev-acp")).toBeUndefined();
});

test("a suffixed organization server keeps its installed marketplace", () => {
	const plugin = { name: "mail", marketplace: "organization-demo" };
	expect(pluginForMcpServer([plugin], "mail-1a2b3c4d", "claude-acp")).toBe(
		plugin,
	);
});
