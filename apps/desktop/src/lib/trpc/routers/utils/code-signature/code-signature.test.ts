import { describe, expect, test } from "bun:test";
import { teamIdFromCodesign } from "./code-signature";

describe("teamIdFromCodesign", () => {
	test("reads the team that signed the binary", () => {
		const output =
			"Executable=/tmp/gh\nAuthority=Developer ID Application: GitHub (VEKTX9H2N7)\nTeamIdentifier=VEKTX9H2N7\n";
		expect(teamIdFromCodesign(output)).toBe("VEKTX9H2N7");
	});

	test("an ad-hoc signature names no team", () => {
		expect(
			teamIdFromCodesign("Signature=adhoc\nTeamIdentifier=not set\n"),
		).toBeNull();
	});

	test("output without a TeamIdentifier line names no team", () => {
		expect(teamIdFromCodesign("Executable=/tmp/gh\n")).toBeNull();
	});
});
