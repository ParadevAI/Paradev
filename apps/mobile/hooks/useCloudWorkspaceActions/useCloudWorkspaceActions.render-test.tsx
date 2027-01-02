import { afterAll, afterEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const answer = Promise.withResolvers<{
	running: boolean;
	restarted: boolean;
}>();
let deleteWorkspace = async () => {};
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
			cloudWorkspace: {
				delete: { mutate: () => deleteWorkspace() },
				setMachineSize: { mutate: () => answer.promise },
				unarchive: { mutate: async () => {} },
			},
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
const { draftKeysFor, useComposerDraftsStore } = await import(
	"@/screens/(authenticated)/stores/composerDraftsStore"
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

test("a draft goes with an archived workspace, not with one that failed to archive or was restarted", async () => {
	const queryClient = new QueryClient();
	const { result } = renderHook(useCloudWorkspaceActions, {
		wrapper: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
	const key = draftKeysFor(null, null).workspace("box");
	const draft = () => useComposerDraftsStore.getState().draftsByKey[key]?.text;
	useComposerDraftsStore.getState().setText(key, "half a message");

	await act(() => result.current.retry("box"));
	expect(draft()).toBe("half a message");

	deleteWorkspace = async () => {
		throw new Error("offline");
	};
	await act(() => result.current.archive("box").catch(() => {}));
	expect(draft()).toBe("half a message");

	deleteWorkspace = async () => {};
	await act(() => result.current.archive("box"));
	expect(draft()).toBeUndefined();
});
