import { describe, expect, test } from "bun:test";

import {
	adminReturnUrl,
	agentsRewriteUrl,
	isAgentsRoute,
	isAuthPageRoute,
	isInternalRoute,
	isPublicRoute,
	safeRedirectUrl,
} from "./proxy-routes";

describe("isPublicRoute", () => {
	test.each([
		"/sign-in",
		"/sign-in/callback",
		"/sign-up",
		"/auth/desktop",
		"/auth/integration-connect",
		"/auth/suspended",
		"/auth/desktop/success",
		"/api/auth/desktop",
		"/api/auth/desktop/callback",
		"/accept-invitation",
		"/accept-invitation/invitation-123",
		"/cli/auth/code",
		"/cli/auth/code/success",
		"/tasks/my-slug",
		"/automations/automation-123",
		"/workspaces/f48e8a62-ac73-4e31-b9bd-7477932fd0ee",
		"/plugins",
		"/plugins/linear",
		"/environments/environment-123",
		"/page",
		"/page/my-published-page",
		"/chats/group-123/threads/thread-123",
		"/robots.txt",
	])("allows the exact public route or its children: %s", (pathname: string) => {
		expect(isPublicRoute(pathname)).toBe(true);
	});

	test.each([
		"/",
		"/dashboard",
		"/sign-internal",
		"/sign-internal/settings",
		"/sign-upgrade",
		"/auth/desktopish",
		"/auth/suspended-other",
		"/auth/integration-connect-other",
		"/api/auth/desktopish",
		"/accept-invitation-list",
		"/cli/auth/codegen",
		"/tasksy",
		"/automations-overview",
		"/workspaces-list",
		"/environmentsy",
		"/pages",
		"/chats",
		"/chats/group-123",
		"/chats/group-123/threads",
		"/chats/group-123/threads/thread-123/settings",
	])("keeps sibling routes protected: %s", (pathname: string) => {
		expect(isPublicRoute(pathname)).toBe(false);
	});
});

describe("isAuthPageRoute", () => {
	test.each([
		"/sign-in",
		"/sign-in/callback",
		"/sign-up",
		"/sign-up/verify",
	])("matches auth page routes exactly or by child path: %s", (pathname: string) => {
		expect(isAuthPageRoute(pathname)).toBe(true);
	});

	test.each([
		"/",
		"/dashboard",
		"/sign-internal",
		"/sign-internal/settings",
		"/sign-upgrade",
	])("does not match sibling routes for authenticated redirects: %s", (pathname: string) => {
		expect(isAuthPageRoute(pathname)).toBe(false);
	});
});

describe("isInternalRoute", () => {
	test.each([
		"/design",
		"/design/tokens",
	])("matches internal routes exactly or by child path: %s", (pathname: string) => {
		expect(isInternalRoute(pathname)).toBe(true);
	});

	test.each([
		"/",
		"/designer",
		"/dashboard",
	])("keeps sibling routes out of the internal gate: %s", (pathname: string) => {
		expect(isInternalRoute(pathname)).toBe(false);
	});
});

describe("safeRedirectUrl", () => {
	const origin = "https://app.superset.sh";

	test("keeps a same-origin path with its query", () => {
		expect(safeRedirectUrl("/settings?tab=billing", origin)?.href).toBe(
			"https://app.superset.sh/settings?tab=billing",
		);
	});

	test("rejects other origins, including ones URL parsing creates", () => {
		for (const value of [
			null,
			"",
			"https://evil.example",
			"//evil.example",
			"/\\evil.example",
			"/\t/evil.example",
			"/\n/evil.example",
			"/\r\\evil.example",
		]) {
			expect(safeRedirectUrl(value, origin)).toBeNull();
		}
	});

	test("rejects auth pages so a signed-in redirect cannot loop", () => {
		expect(safeRedirectUrl("/sign-in?redirect=/x", origin)).toBeNull();
		expect(safeRedirectUrl("/sign-up", origin)).toBeNull();
	});
});

describe("isAgentsRoute", () => {
	test.each([
		"/agents",
		"/agents/",
		"/agents/workspace/abc",
	])("matches %s", (pathname: string) => {
		expect(isAgentsRoute(pathname)).toBe(true);
	});

	test.each([
		"/agentsy",
		"/",
		"/workspaces/abc",
	])("does not match %s", (pathname: string) => {
		expect(isAgentsRoute(pathname)).toBe(false);
	});
});

describe("agentsRewriteUrl", () => {
	test("keeps the path and query on the agents deployment", () => {
		const url = agentsRewriteUrl(
			new URL("https://app.superset.sh/agents/workspace/abc?tab=chat"),
			"https://superset-agents.vercel.app",
		);
		expect(url.href).toBe(
			"https://superset-agents.vercel.app/agents/workspace/abc?tab=chat",
		);
	});
});

describe("adminReturnUrl", () => {
	const admin = "https://admin.example.com";

	test("keeps a URL on exactly the admin origin, path and query", () => {
		expect(adminReturnUrl(`${admin}/hiring/1?tab=x`, admin)?.href).toBe(
			`${admin}/hiring/1?tab=x`,
		);
		expect(
			adminReturnUrl(`${admin}/hiring`, `${admin}/ignored/path`),
		).not.toBeNull();
	});

	test.each([
		null,
		"",
		"/hiring",
		"//admin.example.com/x",
		"https://evil.example/x",
		"https://evil.example@admin.example.com/x",
		"https://admin.example.com@evil.example/x",
		"https://admin.example.com:8443/x",
		"http://admin.example.com/x",
		"https://admin.example.com.evil.example/x",
		"https://evil-admin.example.com/x",
		"https://sub.admin.example.com/x",
		"https://other.example.com/x",
		"https:\\\\evil.example\\x",
		"https:/\\evil.example/x",
		"javascript:alert(1)",
		"data:text/html,x",
	])("rejects %s", (redirect) => {
		expect(adminReturnUrl(redirect, admin)).toBeNull();
	});

	test("a backslash after the host stays on the admin origin", () => {
		const url = adminReturnUrl(
			"https://admin.example.com\\@evil.example/x",
			admin,
		);
		expect(url?.href).toBe(`${admin}/@evil.example/x`);
	});

	test("matches nothing when the admin URL is malformed", () => {
		expect(adminReturnUrl(`${admin}/x`, "not a url")).toBeNull();
	});

	test("matches nothing when the admin URL is not http or https", () => {
		expect(adminReturnUrl("data:text/html,x", "data:text/html,y")).toBeNull();
		expect(adminReturnUrl("file:///etc/passwd", "file:///tmp")).toBeNull();
	});

	test("matches nothing when no admin URL is configured", () => {
		expect(adminReturnUrl(`${admin}/x`, undefined)).toBeNull();
	});
});
