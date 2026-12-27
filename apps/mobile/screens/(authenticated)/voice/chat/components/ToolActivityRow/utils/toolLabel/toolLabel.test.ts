import { describe, expect, test } from "bun:test";
import { initI18n } from "@superset/i18n";
import { toolLabel } from "./toolLabel";

initI18n();

const NO_SUBJECT_LABELS: Record<string, string> = {
	get_workspace: "Looking up a workspace",
	list_sessions: "Listing sessions",
	read_session: "Reading a session",
	list_pull_requests: "Checking pull requests",
	open_page: "Opening a page",
	show: "Opening a screen",
	send_message: "Sending a message",
	restart_workspace: "Restarting a workspace",
	start_agent: "Starting an agent",
	stop_agent: "Stopping an agent",
};

describe("toolLabel", () => {
	test("names the subject when there is one", () => {
		expect(toolLabel("read_session", "mobile-storybook")).toBe(
			"Reading mobile-storybook",
		);
		expect(toolLabel("send_message", "api")).toBe("Sending a message to api");
	});

	test("reads as a whole phrase with no subject", () => {
		for (const [name, label] of Object.entries(NO_SUBJECT_LABELS)) {
			expect(toolLabel(name, null)).toBe(label);
		}
	});

	test("an unknown tool shows its raw name", () => {
		expect(toolLabel("search_linear_issues", null)).toBe(
			"search_linear_issues",
		);
	});
});
