import { expect, test } from "bun:test";
import { signInInstructions } from "./signInInstructions";

test.each([
	false,
	true,
])("only ask to continue when the action is available (cloud: %s)", (cloud) => {
	const blocked = signInInstructions(cloud, false)
		.map((line) => line.message)
		.join(" ");
	expect(blocked).toContain(cloud ? "workspace creator" : "terminal");
	expect(blocked).toContain("background tasks");
	expect(blocked).toContain("message queue");
	expect(blocked).not.toMatch(/continue/i);
	expect(
		signInInstructions(cloud, true)
			.map((line) => line.message)
			.join(" "),
	).toMatch(/continue/i);
});
