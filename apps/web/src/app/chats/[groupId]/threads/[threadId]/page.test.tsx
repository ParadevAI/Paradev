import { expect, test } from "bun:test";
import ThreadDeepLinkPage from "./page";

test("a thread's address opens its chat in the desktop app, with the thread to show", async () => {
	const page = await ThreadDeepLinkPage({
		params: Promise.resolve({ groupId: "g-1", threadId: "t-1" }),
	});
	expect(page.props.path).toBe("chats/g-1?thread=t-1");
});
