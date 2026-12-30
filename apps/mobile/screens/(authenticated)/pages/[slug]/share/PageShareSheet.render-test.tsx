import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const SCREENS = "@/screens/(authenticated)";
const page = { id: "page-1", url: "https://x/p", sharedVersion: null };
mockNative({
	"@/lib/trpc/client": {
		apiClient: {
			page: {
				access: { query: async () => ({ owner: null, canEdit: true }) },
				versions: { query: async () => [] },
				sharing: { get: { query: async () => ({ grantees: [] }) } },
				setSharedVersion: {
					mutate: async () => {
						throw new Error("Page not found");
					},
				},
			},
		},
	},
	[`${SCREENS}/pages/hooks/usePages`]: {
		usePageQuery: () => ({ data: page, isError: false }),
	},
	[`${SCREENS}/components/ShareAccess`]: {
		granteeKey: () => "",
		ShareAccessSheet: ({ extra }: { extra: React.ReactNode }) => extra,
		shareLoadOf: () => ({ state: "ready", retry: () => {} }),
		useShareDirectory: () => ({ currentUserId: "user_maya" }),
	},
	[`${SCREENS}/pages/[slug]/share/hooks/usePageGeneralAccess`]: {
		usePageGeneralAccess: () => ({}),
	},
	[`${SCREENS}/pages/[slug]/share/components/SharedVersionRow`]: {
		SharedVersionRow: (props: { onChange: (version: number) => void }) => (
			<button type="button" onClick={() => props.onChange(1)} />
		),
	},
});
const { cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { PageShareSheet } = await import("./PageShareSheet");

afterEach(cleanup);

test("a refused shared version change says so", async () => {
	const view = render(
		<QueryClientProvider client={new QueryClient()}>
			<PageShareSheet />
		</QueryClientProvider>,
	);
	fireEvent.click(view.getByRole("button"));
	await waitFor(() =>
		expect(alerts).toEqual([
			["Could not change the shared version", "Page not found"],
		]),
	);
});
