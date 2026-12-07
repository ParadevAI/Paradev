import { describe, expect, test } from "bun:test";
import {
	createGuestDeepLinkPrompt,
	deepLinkTarget,
} from "./guest-deep-link-prompt";

describe("createGuestDeepLinkPrompt", () => {
	test("opens the link only when the user accepts", async () => {
		const opened: string[] = [];
		const answers = [true, false];
		const prompt = createGuestDeepLinkPrompt({
			confirm: async () => answers.shift() ?? false,
			open: async (url) => {
				opened.push(url);
			},
		});
		await prompt("superset://tasks/a");
		await prompt("superset://tasks/b");
		expect(opened).toEqual(["superset://tasks/a"]);
	});

	test("drops links that arrive while a prompt is open", async () => {
		const asked: string[] = [];
		let answer: (value: boolean) => void = () => {};
		const prompt = createGuestDeepLinkPrompt({
			confirm: (url) => {
				asked.push(url);
				return new Promise((resolve) => {
					answer = resolve;
				});
			},
			open: async () => {},
		});
		const first = prompt("superset://tasks/a");
		await prompt("superset://tasks/b");
		answer(false);
		await first;
		expect(asked).toEqual(["superset://tasks/a"]);
	});
});

describe("deepLinkTarget", () => {
	test("keeps the scheme, host and path", () => {
		expect(deepLinkTarget("paradev://tasks/abc")).toBe("paradev://tasks/abc");
	});

	test("drops the query and fragment", () => {
		expect(deepLinkTarget("paradev://auth/callback?token=t&state=s#frag")).toBe(
			"paradev://auth/callback",
		);
	});

	test("keeps everything before the query as written", () => {
		expect(deepLinkTarget("paradev://evil@tasks/foo?x=1")).toBe(
			"paradev://evil@tasks/foo",
		);
	});
});
