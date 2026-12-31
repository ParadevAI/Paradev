import { describe, expect, test } from "bun:test";
import { parseLaunchCommand } from "./useLaunchPlanCommand";

describe("parseLaunchCommand", () => {
	test("reads a plan command and leaves agent commands and paths alone", () => {
		expect(parseLaunchCommand(" /plan ")).toEqual({
			name: "plan",
			hasArgs: false,
		});
		expect(parseLaunchCommand("/Default")).toEqual({
			name: "default",
			hasArgs: false,
		});
		expect(parseLaunchCommand("/plan add a README")).toEqual({
			name: "plan",
			hasArgs: true,
		});
		expect(parseLaunchCommand("/planner")).toBeNull();
		expect(parseLaunchCommand("/plan/notes.md")).toBeNull();
		expect(parseLaunchCommand("make a /plan")).toBeNull();
	});
});
