import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

let destroy: () => Promise<void>;
let confirmDelete: (() => void) | undefined;
mockNative({
	"@/lib/auth/client": {
		useSession: () => ({
			data: { user: { id: "maya" }, session: { activeOrganizationId: "org" } },
		}),
	},
	"@/lib/errors": { errorCopy: () => "", isTransportError: () => false },
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({
			workspaceCleanup: { destroy: { mutate: () => destroy() } },
			workspace: { list: { query: async () => [{ id: "workspace" }] } },
		}),
	},
	"@/hooks/useHostWorkspaces": {
		getHostWorkspacesQueryPrefix: () => ["workspaces"],
		removeCachedWorkspace: () => {},
	},
});
const { Alert } = await import("react-native");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { act, cleanup, renderHook } = await import("@testing-library/react");
const { draftKeysFor, useComposerDraftsStore } = await import(
	"@/screens/(authenticated)/stores/composerDraftsStore"
);
const { useDeleteWorkspace } = await import("./useDeleteWorkspace");

const KEY = draftKeysFor("maya", "org").workspace("workspace");

beforeEach(() => {
	Alert.alert = (_title, _message, buttons) => {
		confirmDelete ??= buttons?.find(
			(button) => button.style === "destructive",
		)?.onPress;
	};
	useComposerDraftsStore.getState().setText(KEY, "half a message");
});
afterEach(cleanup);

async function deleteWorkspace() {
	confirmDelete = undefined;
	const { result } = renderHook(useDeleteWorkspace, {
		wrapper: ({ children }) => (
			<QueryClientProvider client={new QueryClient()}>
				{children}
			</QueryClientProvider>
		),
	});
	result.current({
		id: "workspace",
		name: "workspace",
		type: "worktree",
		hostId: "host",
		hostUrl: "http://host",
	});
	await act(async () => confirmDelete?.());
}

test("only a workspace that is really deleted takes its draft with it", async () => {
	destroy = async () => {
		throw new Error("refused");
	};
	await deleteWorkspace();
	expect(useComposerDraftsStore.getState().draftsByKey[KEY]?.text).toBe(
		"half a message",
	);

	destroy = async () => {};
	await deleteWorkspace();
	expect(useComposerDraftsStore.getState().draftsByKey[KEY]).toBeUndefined();
});
