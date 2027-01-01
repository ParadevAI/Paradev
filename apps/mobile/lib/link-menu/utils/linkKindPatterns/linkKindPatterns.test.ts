import { expect, test } from "bun:test";
import { linkMenuTarget } from "../linkMenuTarget";
import { LINK_KIND_PATTERNS } from "./linkKindPatterns";

function kindByPattern(url: string) {
	return Object.entries(LINK_KIND_PATTERNS)
		.sort(([, a], [, b]) => b.length - a.length)
		.find(([, pattern]) => new RegExp(pattern).test(url))?.[0];
}

test("the native patterns name the same kind as the link menu of the app", () => {
	for (const url of [
		"https://expo.dev/x",
		"example.com/x",
		"superset://workspace/ws-1",
		"src/app.ts:12",
		"main.ts:12",
		"makefile:12",
		"file:///workspace/src/app.ts",
		"mailto:a@example.com",
		"tel:123",
		"superset://tasks/fix-login",
	]) {
		const { browserUrl, isFile } = linkMenuTarget(url, "https://web.test");
		expect([url, kindByPattern(url)]).toEqual([
			url,
			browserUrl ? "web" : isFile ? "file" : "other",
		]);
	}
});
