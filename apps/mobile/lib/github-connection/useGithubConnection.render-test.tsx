import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
const refuse = async () => {
	throw new Error("GitHub is not configured");
};
mockNative({
	"@/lib/trpc/client": {
		apiClient: {
			githubUser: {
				get: { query: async () => ({ available: true, connection: null }) },
				connect: { mutate: refuse },
				disconnect: { mutate: refuse },
			},
		},
	},
});
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useGithubConnection } = await import("./useGithubConnection");

beforeEach(() => {
	alerts.length = 0;
});
afterEach(cleanup);

test.each([
	["connect", "Could not connect GitHub"],
	["disconnect", "Could not disconnect GitHub"],
] as const)("a failed %s says so", async (action, title) => {
	const queryClient = new QueryClient();
	const { result, unmount } = renderHook(() => useGithubConnection(), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
	await act(async () => {
		await result.current[action].mutateAsync().catch(() => {});
	});
	unmount();
	expect(alerts).toEqual([[title, "GitHub is not configured"]]);
});
