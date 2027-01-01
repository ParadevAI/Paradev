import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const answer = Promise.withResolvers<{
	running: boolean;
	restarted: boolean;
}>();
mockNative({
	"@/hooks/useArchivedCloudWorkspaces": {
		getArchivedCloudWorkspacesQueryKey: () => ["archived"],
	},
	"@/hooks/useCloudWorkspaces": {
		getCloudWorkspacesQueryKey: () => ["active"],
	},
	"@/hooks/useSandboxAccess": { SANDBOX_WAKE_QUERY_KEY: ["wake"] },
	"@/lib/auth/client": { useSession: () => ({ data: null }) },
	"@/lib/sandbox-access": { clearSandboxAccess: () => {} },
	"@/lib/trpc/client": {
		apiClient: {
			cloudWorkspace: { setMachineSize: { mutate: () => answer.promise } },
		},
	},
});
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useBoxOutOfMemory, useBoxPressureStore } = await import(
	"@/hooks/useBoxPressure"
);
const { useCloudWorkspaceActions } = await import("./useCloudWorkspaceActions");

afterEach(cleanup);

const report = (level: "busy" | "critical", at: number) =>
	act(() =>
		useBoxPressureStore.getState().apply({
			type: "box-pressure",
			snapshot: true,
			workspaces: { box: { level, limitedBy: ["memory"], at } },
		}),
	);

test("a low-memory report from before a resize no longer counts, a new one does", async () => {
	const queryClient = new QueryClient();
	const { result } = renderHook(
		() => ({
			outOfMemory: useBoxOutOfMemory("box"),
			resize: useCloudWorkspaceActions().resize,
		}),
		{
			wrapper: ({ children }) => (
				<QueryClientProvider client={queryClient}>
					{children}
				</QueryClientProvider>
			),
		},
	);
	report("critical", 1);
	const seen = [result.current.outOfMemory];

	let resize: Promise<unknown> = Promise.resolve();
	act(() => {
		resize = result.current.resize("box", "medium", {
			asleep: false,
		});
	});
	seen.push(result.current.outOfMemory);

	await act(async () => {
		answer.resolve({ running: true, restarted: false });
		await resize;
	});
	// The hub refreshes the time of a report it already holds.
	report("critical", 2);
	seen.push(result.current.outOfMemory);

	report("busy", 3);
	report("critical", 4);
	seen.push(result.current.outOfMemory);

	expect(seen).toEqual([true, false, false, true]);
});
