import { expect, test } from "bun:test";
import { linkDestination } from "./linkDestination";

const chat = {
	webUrl: "https://app.paradev.com",
	workspaceId: "ws-1",
	repo: { owner: "paradevai", name: "paradev" },
};
const PR = "https://github.com/ParadevAI/paradev/pull/12/files";

test("a pull request opens in the app only for the workspace's repository", () => {
	expect(linkDestination(PR, chat)).toMatchObject({
		to: "pull-request",
		pullNumber: 12,
	});
	const other = "https://github.com/expo/expo/pull/12";
	expect(linkDestination(other, chat)).toEqual({ to: "browser", url: other });
	expect(linkDestination(PR, { ...chat, repo: null }).to).toBe("browser");
});

test("a caller that names no repository opens every pull request in the app", () => {
	const { repo: _repo, ...terminal } = chat;
	expect(
		linkDestination("https://github.com/expo/expo/pull/12", terminal).to,
	).toBe("pull-request");
});

test("a file opens in the viewer at its line, and needs a workspace", () => {
	expect(linkDestination("src/app.ts:12", chat)).toEqual({
		to: "file",
		workspaceId: "ws-1",
		path: "src/app.ts",
		line: 12,
	});
	expect(linkDestination("src/app.ts:12", { webUrl: chat.webUrl }).to).toBe(
		"browser",
	);
});

test("an app link without a screen opens its web page", () => {
	expect(linkDestination("superset://automations/a-1", chat)).toEqual({
		to: "browser",
		url: "https://app.paradev.com/automations/a-1",
	});
});
