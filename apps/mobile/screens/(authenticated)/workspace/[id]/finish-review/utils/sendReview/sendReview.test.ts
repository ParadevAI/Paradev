import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import {
	QueryClient,
	QueryClientProvider,
	useMutation,
} from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import {
	type DraftComment,
	useDraftCommentsStore,
} from "../../../stores/draftCommentsStore";
import { sendReview } from "./sendReview";

registerDom();
afterAll(unregisterDom);
const { cleanup, renderHook } = await import("@testing-library/react");
afterEach(cleanup);

const draft = (id: string): DraftComment => ({
	id,
	path: "login.js",
	side: "new",
	line: 2,
	lineText: "return null;",
	body: `comment ${id}`,
	createdAt: 1,
});

const store = () => useDraftCommentsStore.getState();
const left = (workspaceId: string) =>
	store().commentsByWorkspace[workspaceId]?.map((comment) => comment.body);

beforeEach(() => {
	useDraftCommentsStore.setState({
		commentsByWorkspace: {
			w1: [draft("a"), draft("b")],
			w2: [draft("other")],
		},
	});
});

/** A new session's launch: the sheet that starts it closes before it answers. */
function launchFromClosedSheet() {
	const launch = Promise.withResolvers<void>();
	const client = new QueryClient();
	const sheet = renderHook(
		() => useMutation({ mutationFn: () => launch.promise }),
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(QueryClientProvider, { client }, children),
		},
	);
	const sent = sendReview({
		workspaceId: "w1",
		comments: store().commentsByWorkspace.w1 ?? [],
		send: () => sheet.result.current.mutateAsync(),
	});
	sheet.unmount();
	return { launch, sent };
}

test("a sent review drops its drafts though its sheet closed first", async () => {
	const { launch, sent } = launchFromClosedSheet();
	expect(left("w1")).toEqual(["comment a", "comment b"]);
	launch.resolve();
	await sent;
	expect(left("w1")).toEqual([]);
	expect(left("w2")).toEqual(["comment other"]);
});

test("a draft added or edited while the review is sent stays", async () => {
	const { launch, sent } = launchFromClosedSheet();
	store().updateComment("w1", "b", "edited");
	store().addComment("w1", draft("c"));
	launch.resolve();
	await sent;
	expect(left("w1")).toEqual(["edited", "comment c"]);
});

test("a review that was not sent keeps its drafts", async () => {
	const { launch, sent } = launchFromClosedSheet();
	launch.reject(new Error("host offline"));
	await expect(sent).rejects.toThrow("host offline");
	expect(left("w1")).toEqual(["comment a", "comment b"]);
});
