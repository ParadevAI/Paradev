import { expect, test } from "bun:test";
import { linkMenuTarget } from "./linkMenuTarget";

const WEB = "https://app.paradev.com";

test("a link with a web address opens and shares that address", () => {
	expect(linkMenuTarget("https://expo.dev/x", WEB).browserUrl).toBe(
		"https://expo.dev/x",
	);
	expect(linkMenuTarget("example.com/x", WEB).browserUrl).toBe(
		"https://example.com/x",
	);
	expect(linkMenuTarget("superset://workspace/ws-1", WEB).browserUrl).toBe(
		`${WEB}/workspaces/ws-1`,
	);
});

test("a file, a mail link and a task link have nothing to open in a browser", () => {
	expect(linkMenuTarget("src/app.ts:12", WEB)).toEqual({
		browserUrl: null,
		isFile: true,
	});
	for (const url of ["mailto:a@example.com", "superset://tasks/fix-login"])
		expect(linkMenuTarget(url, WEB)).toEqual({
			browserUrl: null,
			isFile: false,
		});
});
