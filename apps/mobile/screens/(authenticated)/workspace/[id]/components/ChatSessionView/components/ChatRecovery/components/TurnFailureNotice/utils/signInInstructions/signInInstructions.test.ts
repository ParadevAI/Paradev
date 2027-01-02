import { expect, test } from "bun:test";
import type { CloudSignIn } from "../../types";
import { signInInstructions } from "./signInInstructions";

const text = (cloud: CloudSignIn | undefined, canContinue: boolean) =>
	signInInstructions(cloud, canContinue)
		.map((line) => line.message)
		.join(" ");

const cases: [string, CloudSignIn | undefined, RegExp][] = [
	["a host", undefined, /terminal/],
	["the creator", { by: "viewer", state: "needed" }, /your agent account/],
	["a new sign-in", { by: "viewer", state: "renewed" }, /up to date/],
	["a manual sign-in", { by: "viewer", state: "manual" }, /your script/],
	["a guest", { by: "creator", name: null }, /workspace creator/],
	[
		"a Grok guest",
		{ by: "creator", name: null, inTerminal: true },
		/workspace creator.*terminal/,
	],
	[
		"a Grok guest who knows the creator",
		{ by: "creator", name: "Maya", inTerminal: true },
		/created this workspace.*terminal/,
	],
];

test.each(
	cases,
)("%s: only ask to continue when the action is available", (_, cloud, who) => {
	const blocked = text(cloud, false);
	expect(blocked).toMatch(who);
	expect(blocked).toContain("background tasks");
	expect(blocked).toContain("message queue");
	expect(blocked).not.toMatch(/continue/i);
	expect(text(cloud, true)).toMatch(/continue/i);
	expect(text(cloud, true)).not.toMatch(/desktop/i);
});

test("says nothing about who must act until that is known", () => {
	expect(signInInstructions({ by: "unknown" }, true)).toEqual([]);
});

test("a sign-in that could not be checked is not reported as missing", () => {
	expect(text({ by: "viewer", state: "unchecked" }, true)).toBe(
		"Could not load your agent accounts.",
	);
});
