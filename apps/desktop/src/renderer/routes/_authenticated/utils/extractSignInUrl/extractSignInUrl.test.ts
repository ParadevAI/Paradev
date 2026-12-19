import { describe, expect, test } from "bun:test";
import { extractSignInUrl } from "./extractSignInUrl";

const URL =
	"https://claude.ai/oauth/authorize?code=true&client_id=abc&state=xyz";

describe("extractSignInUrl", () => {
	test("finds the link on one line", () => {
		expect(extractSignInUrl(`Browser didn't open? Use this:\n${URL}\n`)).toBe(
			URL,
		);
	});

	test("joins a link the CLI wrapped over lines", () => {
		const wrapped = `\u001b[2m${URL.slice(0, 30)}\n${URL.slice(30, 50)}\n${URL.slice(50)}\u001b[0m\n\nPaste code here if prompted >`;
		expect(extractSignInUrl(wrapped)).toBe(URL);
	});

	test("stops at a line of prose", () => {
		expect(extractSignInUrl(`${URL}\nPaste code here if prompted >`)).toBe(URL);
	});

	test("ignores links that are not sign-in links", () => {
		expect(extractSignInUrl("See https://docs.anthropic.com/help\n")).toBe(
			null,
		);
	});
});
