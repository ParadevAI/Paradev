import { describe, expect, test } from "bun:test";
import { withLaunchSource } from "../agent-launch-analytics/agent-launch-analytics.ts";
import { isRemoteUser } from "./remote-user.ts";

describe("isRemoteUser", () => {
	test("a caller through the relay is a person on another machine", () => {
		expect(isRemoteUser(false)).toBe(true);
		expect(withLaunchSource("cli", () => isRemoteUser(false))).toBe(true);
	});

	test("an automation through the relay keeps the host's native clipboard and browser", () => {
		expect(withLaunchSource("automation", () => isRemoteUser(false))).toBe(
			false,
		);
	});

	test("a local caller, or one from before the header, is not remote", () => {
		expect(isRemoteUser(true)).toBe(false);
		expect(isRemoteUser(undefined)).toBe(false);
	});
});
