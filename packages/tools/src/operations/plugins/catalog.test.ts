import { describe, expect, test } from "bun:test";
import { type CatalogRow, pluginStatus, rankPlugins } from "./catalog";

function row(overrides: Partial<CatalogRow>): CatalogRow {
	return {
		name: "plugin",
		displayName: "Plugin",
		description: "",
		category: "Developer tools",
		marketplace: "superset",
		skills: [],
		connector: null,
		installed: true,
		enabled: true,
		connections: [],
		...overrides,
	} as CatalogRow;
}

const LINEAR = row({
	name: "linear",
	displayName: "Linear",
	description: "Create and update issues and projects",
	connector: "linear",
	installed: false,
});
const GITHUB = row({
	name: "github",
	displayName: "GitHub",
	description: "Pull requests, issues and code review",
	connector: "github",
	connections: [{ id: "c1" }] as CatalogRow["connections"],
});
const GMAIL = row({
	name: "gmail",
	displayName: "Gmail",
	description: "Read and send email",
	connector: "google",
	enabled: false,
});

describe("rankPlugins", () => {
	test("puts a plugin named in the query first, whatever its status", () => {
		expect(
			rankPlugins([GITHUB, GMAIL, LINEAR], "file a linear issue", 5).map(
				(match) => match.name,
			),
		).toEqual(["linear", "github"]);
	});

	test("short filler words do not match plugin names", () => {
		const slack = row({
			name: "slack",
			displayName: "Slack",
			description: "Send messages to channels",
		});
		expect(
			rankPlugins([GITHUB, LINEAR, slack], "post it in slack", 5).map(
				(match) => match.name,
			),
		).toEqual(["slack"]);
	});

	test("reads a hyphenated word as one word", () => {
		expect(
			rankPlugins([GITHUB, GMAIL], "send an e-mail", 5).map(
				(match) => match.name,
			),
		).toEqual(["gmail"]);
	});

	test("on an equal match, offers the plugin the user can already use", () => {
		const jira = row({
			name: "jira",
			displayName: "Jira",
			description: "Pull requests, issues and code review",
			installed: false,
		});
		expect(
			rankPlugins([jira, GITHUB], "issues", 5).map((match) => match.name),
		).toEqual(["github", "jira"]);
	});

	test("finds nothing for a query with no usable words", () => {
		expect(rankPlugins([LINEAR], "a ?", 5)).toEqual([]);
	});
});

describe("pluginStatus", () => {
	test("reads each step the user still has to take", () => {
		expect(pluginStatus(LINEAR)).toBe("not_installed");
		expect(pluginStatus(GMAIL)).toBe("disabled");
		expect(pluginStatus(row({ connector: "slack" }))).toBe("needs_connection");
		expect(pluginStatus(GITHUB)).toBe("ready");
	});
});
