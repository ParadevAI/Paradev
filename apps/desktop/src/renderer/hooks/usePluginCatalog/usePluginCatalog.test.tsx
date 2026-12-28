import { afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { QueryClient } = await import("@tanstack/react-query");
const { cleanup, renderHook } = await import("@testing-library/react");
const { getQueryKey } = await import("@trpc/react-query");
const { cloudTrpc } = await import("renderer/lib/cloud-trpc");
const { StoryElectronTrpcProvider } = await import(
	"renderer/lib/storybook/StoryElectronTrpcProvider"
);
const { INCLUDE_ORGANIZATION, usePluginCatalog } = await import(
	"./usePluginCatalog"
);

afterEach(cleanup);

const row = (marketplace: string) => ({
	name: "linear",
	displayName: "Linear",
	marketplace,
	installed: true,
	enabled: true,
	connections: [],
	accounts: [],
	skills: [],
});

test("lists same-named plugins of every marketplace", () => {
	const queryClient = new QueryClient();
	queryClient.setQueryData(
		getQueryKey(cloudTrpc.plugins.list, INCLUDE_ORGANIZATION, "query"),
		[row("superset"), row("organization-org-1")],
	);
	const client = cloudTrpc.createClient({ links: [] });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<cloudTrpc.Provider client={client} queryClient={queryClient}>
			<StoryElectronTrpcProvider answers={{}}>
				{children}
			</StoryElectronTrpcProvider>
		</cloudTrpc.Provider>
	);

	const { result } = renderHook(() => usePluginCatalog(), { wrapper });

	expect(result.current.plugins.map((plugin) => plugin.marketplace)).toEqual([
		"superset",
		"organization-org-1",
	]);
});
