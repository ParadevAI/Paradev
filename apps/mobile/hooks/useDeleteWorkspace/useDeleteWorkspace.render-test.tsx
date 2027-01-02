import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

let destroy: () => Promise<void>;
let listed: { id: string }[];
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
			workspace: { list: { query: async () => listed } },
		}),
	},
	"@/hooks/useHostWorkspaces": {
		getHostWorkspacesQueryPrefix: () => ["workspaces"],
		removeCachedWorkspace: () => {},
	},
});
const { Alert } = await import("react-native");
const { TRPCClientError } = await import("@trpc/client");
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

const timeout = () => new Error("relay timed out");
const inProgress = () =>
	Object.assign(new TRPCClientError("in progress"), {
		data: { deleteInProgress: { kind: "DELETE_IN_PROGRESS" } },
	});

test.each([
	["the host answers", undefined, [], undefined],
	[
		"the relay times out and the host no longer lists it",
		timeout,
		[],
		undefined,
	],
	[
		"another delete runs and the host no longer lists it",
		inProgress,
		[],
		undefined,
	],
	[
		"the relay times out and the host still lists it",
		timeout,
		[{ id: "workspace" }],
		"half a message",
	],
	[
		"another delete runs and the host still lists it",
		inProgress,
		[{ id: "workspace" }],
		"half a message",
	],
])("the draft after a delete where %s", async (_name, failure, rows, left) => {
	listed = rows;
	destroy = async () => {
		if (failure) throw failure();
	};
	await deleteWorkspace();
	expect(useComposerDraftsStore.getState().draftsByKey[KEY]?.text).toBe(left);
});
