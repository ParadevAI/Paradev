import { expect, test } from "bun:test";
import { appLinkFromUrl } from "./appLinks";

const WEB = "https://app.paradev.com";

test("reads pages, workspaces and chats from web links and deep links", () => {
	expect(appLinkFromUrl(`${WEB}/page/launch`, WEB)).toMatchObject({
		kind: "page",
		slug: "launch",
	});
	for (const url of [
		`${WEB}/workspaces/ws-1?sessionId=s-1`,
		"superset://v2-workspace/ws-1?sessionId=s-1",
		"superset-dev://workspace/ws-1?sessionId=s-1",
	]) {
		expect(appLinkFromUrl(url, WEB)).toEqual({
			kind: "workspace",
			workspaceId: "ws-1",
			sessionId: "s-1",
			webUrl: `${WEB}/workspaces/ws-1?sessionId=s-1`,
		});
	}
});

test("a destination without a screen keeps its web address", () => {
	expect(appLinkFromUrl("paradev://tasks/fix-login", WEB)).toEqual({
		kind: "web",
		webUrl: `${WEB}/tasks/fix-login`,
	});
	expect(appLinkFromUrl("superset://settings/environments/e-1", WEB)).toEqual({
		kind: "web",
		webUrl: `${WEB}/environments/e-1`,
	});
});

test("a deep link cannot name another host", () => {
	expect(appLinkFromUrl("superset:////evil.example/x", WEB)?.webUrl).toBe(
		`${WEB}/evil.example/x`,
	);
	for (const path of ["\\evil.example/x", "\t/evil.example/x"])
		expect(appLinkFromUrl(`superset://${path}`, WEB)).toBeNull();
});

test("other links are not app links", () => {
	expect(appLinkFromUrl("https://github.com/a/b", WEB)).toBeNull();
	expect(appLinkFromUrl("src/app.ts", WEB)).toBeNull();
});
