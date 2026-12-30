import { expect, test } from "bun:test";
import { openMessageLink } from "./open-message-link";

function chat(hasFile: ((path: string) => Promise<boolean>) | null = null) {
	const screen = { focused: true };
	const opened: string[] = [];
	return {
		screen,
		opened,
		deps: {
			workspace: { hasFile, isFocused: () => screen.focused },
			openLink: (url: string) => {
				opened.push(url);
				screen.focused = false;
			},
		},
	};
}

test("two quick taps open a link once", async () => {
	const { deps, opened } = chat();
	await Promise.all([
		openMessageLink("src/app.ts", deps),
		openMessageLink("src/app.ts", deps),
	]);
	expect(opened).toEqual(["src/app.ts"]);
});

test("an answer that comes after the user left the chat opens nothing", async () => {
	let answer = (_isFile: boolean) => {};
	const { deps, opened, screen } = chat(
		() =>
			new Promise((resolve) => {
				answer = resolve;
			}),
	);
	const opening = openMessageLink("main.cc", deps);
	screen.focused = false;
	answer(true);
	await opening;
	expect(opened).toEqual([]);
});

test("a reply outside a workspace still opens its links", async () => {
	const opened: string[] = [];
	await openMessageLink("example.com/x", {
		workspace: null,
		openLink: (url) => opened.push(url),
	});
	expect(opened).toEqual(["https://example.com/x"]);
});
