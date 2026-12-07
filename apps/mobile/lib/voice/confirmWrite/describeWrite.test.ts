import { describe, expect, test } from "bun:test";
import { describeWrite } from "./describeWrite";

describe("describeWrite", () => {
	test("shows what the action will send", () => {
		const { detail } = describeWrite("send_message", {
			workspace: "auth",
			text: "  ship it  ",
		});
		expect(detail).toBe("ship it");
	});

	test("cuts long text", () => {
		const { detail } = describeWrite("start_agent", {
			workspace: "auth",
			prompt: "x".repeat(1000),
		});
		expect(detail.length).toBe(301);
	});
});
