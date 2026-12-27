import { describe, expect, test } from "bun:test";

import {
	desktopCheckoutCancelUrl,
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
	test("links back to the desktop's billing page with the org and plan", () => {
		expect(
			desktopCheckoutReturnUrl({
				protocol: "paradev",
				organizationId: "org-1",
				planId: "team_monthly",
			}),
		).toBe(
			"paradev://settings/billing?checkout=success&organization=org-1&plan=team_monthly",
		);
		expect(desktopCheckoutReturnUrl({ protocol: "superset-my-worktree" })).toBe(
			"superset-my-worktree://settings/billing?checkout=success",
		);
	});

	test("encodes values so they cannot add parameters", () => {
		expect(
			desktopCheckoutReturnUrl({
				protocol: "paradev",
				organizationId: "a&checkout=x",
			}),
		).toBe(
			"paradev://settings/billing?checkout=success&organization=a%26checkout%3Dx",
		);
	});

	test("returns nothing for a missing or foreign scheme", () => {
		expect(desktopCheckoutReturnUrl({})).toBeNull();
		expect(desktopCheckoutReturnUrl({ protocol: "https" })).toBeNull();
		expect(desktopCheckoutReturnUrl({ protocol: "javascript" })).toBeNull();
	});
});

describe("desktopCheckoutCancelUrl", () => {
	test("links back to the desktop's billing page", () => {
		expect(desktopCheckoutCancelUrl("paradev")).toBe(
			"paradev://settings/billing",
		);
	});

	test("returns nothing for a missing or foreign scheme", () => {
		expect(desktopCheckoutCancelUrl(undefined)).toBeNull();
		expect(desktopCheckoutCancelUrl("https")).toBeNull();
	});
});
