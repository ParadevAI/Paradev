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
	expect(linkMenuTarget("superset://tasks/fix-login", WEB).browserUrl).toBe(
		`${WEB}/tasks/fix-login`,
	);
});

test("a file and a mail link have nothing to open in a browser", () => {
	expect(linkMenuTarget("src/app.ts:12", WEB)).toEqual({
		browserUrl: null,
		isFile: true,
	});
	expect(linkMenuTarget("mailto:a@example.com", WEB)).toEqual({
		browserUrl: null,
		isFile: false,
	});
});
