import { describe, expect, test } from "bun:test";
import { initI18n } from "@superset/i18n";
import { toolLabel } from "./toolLabel";

initI18n();

const TOOLS_WITH_SUBJECT = [
	"get_workspace",
	"list_sessions",
	"read_session",
	"list_pull_requests",
	"open_page",
	"show",
	"send_message",
	"restart_workspace",
	"start_agent",
	"stop_agent",
];

describe("toolLabel", () => {
	test("names the subject when there is one", () => {
		expect(toolLabel("read_session", "mobile-storybook")).toBe(
			"Reading mobile-storybook",
		);
		expect(toolLabel("send_message", "api")).toBe("Sending a message to api");
	});

	test("reads as a whole phrase with no subject", () => {
		for (const name of TOOLS_WITH_SUBJECT) {
			const label = toolLabel(name, null);
			expect(label).toBe(label.trim());
			expect(label).not.toMatch(/\b(in|to)$/);
		}
		expect(toolLabel("read_session", null)).toBe("Reading a session");
	});

	test("an unknown tool shows its raw name", () => {
		expect(toolLabel("search_linear_issues", null)).toBe(
			"search_linear_issues",
		);
	});
});
