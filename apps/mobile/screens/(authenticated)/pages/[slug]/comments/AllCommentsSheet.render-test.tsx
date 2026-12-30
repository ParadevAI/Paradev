import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const PAGES = "@/screens/(authenticated)/pages";
mockNative({
	[`${PAGES}/hooks/usePages`]: {
		usePageQuery: () => ({ data: { id: "page-1", version: 1 }, error: null }),
	},
	[`${PAGES}/[slug]/hooks/usePageCommentUser`]: {
		usePageCommentUser: () => ({ id: "u1", name: "Maya", image: null }),
	},
	[`${PAGES}/[slug]/components/CommentRow`]: { CommentRow: () => null },
	[`${PAGES}/[slug]/comments/components/ReplyBar`]: { ReplyBar: () => null },
});
const { act, cleanup, render } = await import("@testing-library/react");
const { CloudClientProvider } = await import("@superset/cloud-client");
const { AllCommentsSheet } = await import("./AllCommentsSheet");

afterEach(cleanup);

test("says there are no comments only once the server has answered", async () => {
	let answer: (rows: never[]) => void = () => {};
	const list = new Promise<never[]>((resolve) => {
		answer = resolve;
	});
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<CloudClientProvider
				client={{ pageComment: { list: { query: () => list } } } as never}
			>
				<AllCommentsSheet />
			</CloudClientProvider>
		</QueryClientProvider>,
	);
	expect(view.queryByText("No comments on this page yet")).toBeNull();
	expect(view.queryByRole("progressbar")).not.toBeNull();

	await act(async () => {
		answer([]);
		await new Promise((resolve) => setTimeout(resolve));
	});
	expect(view.queryByText("No comments on this page yet")).not.toBeNull();
});
