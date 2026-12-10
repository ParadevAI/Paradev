import { describe, expect, test } from "bun:test";

import {
	desktopCheckoutReturnUrl,
	isDesktopProtocol,
} from "./desktop-protocol";

describe("isDesktopProtocol", () => {
	test("accepts the schemes the desktop registers", () => {
		expect(isDesktopProtocol("superset")).toBe(true);
		expect(isDesktopProtocol("paradev")).toBe(true);
		expect(isDesktopProtocol("superset-dev")).toBe(true);
		expect(isDesktopProtocol("superset-my-worktree2")).toBe(true);
		expect(isDesktopProtocol("Superset")).toBe(true);
	});

	test("rejects anything that could redirect the token elsewhere", () => {
		expect(isDesktopProtocol("https")).toBe(false);
		expect(isDesktopProtocol("https://attacker.example/?x=")).toBe(false);
		expect(isDesktopProtocol("superset://evil")).toBe(false);
		expect(isDesktopProtocol("paradev-dev")).toBe(false);
		expect(isDesktopProtocol("superset-")).toBe(false);
		expect(isDesktopProtocol("supersets")).toBe(false);
		expect(isDesktopProtocol("javascript")).toBe(false);
		expect(isDesktopProtocol("")).toBe(false);
	});
});

describe("desktopCheckoutReturnUrl", () => {
	test("links back to the desktop's billing page", () => {
		expect(desktopCheckoutReturnUrl("paradev")).toBe(
			"paradev://settings/billing?checkout=success",
		);
		expect(desktopCheckoutReturnUrl("superset-my-worktree")).toBe(
			"superset-my-worktree://settings/billing?checkout=success",
		);
	});

	test("returns nothing for a missing or foreign scheme", () => {
		expect(desktopCheckoutReturnUrl(undefined)).toBeNull();
		expect(desktopCheckoutReturnUrl("https")).toBeNull();
		expect(desktopCheckoutReturnUrl("javascript")).toBeNull();
	});
});
