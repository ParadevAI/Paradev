import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const PAGES = "@/screens/(authenticated)/pages";
const Nothing = () => null;
let refetches = 0;
mockNative({
	"@/lib/trpc/client": {
		apiClient: { page: { access: { query: async () => ({}) } } },
	},
	"@/lib/env": { env: {} },
	"@/lib/host/client": { getHostAuthToken: async () => null },
	"@/screens/(authenticated)/components/PressableScale": {
		PressableScale: Nothing,
	},
	[`${PAGES}/hooks/usePageActions`]: { usePageActions: () => null },
	[`${PAGES}/hooks/usePages`]: {
		usePageQuery: () => ({
			status: "error",
			error: new Error("Something broke"),
			refetch: () => {
				refetches += 1;
			},
		}),
	},
	[`${PAGES}/[slug]/components/CommentPin`]: { CommentPin: Nothing },
	[`${PAGES}/[slug]/components/PageFrame`]: { PageFrame: Nothing },
	[`${PAGES}/[slug]/components/PagePresence`]: { PagePresence: Nothing },
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { CloudClientProvider } = await import("@superset/cloud-client");
const { PageDetailScreen } = await import("./PageDetailScreen");

afterEach(cleanup);

test("a page that failed to load can be asked for again", () => {
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<CloudClientProvider client={{} as never}>
				<PageDetailScreen />
			</CloudClientProvider>
		</QueryClientProvider>,
	);
	expect(view.queryByText("Open in browser")).not.toBeNull();
	fireEvent.click(view.getByText("Try again"));
	expect(refetches).toBe(1);
});
