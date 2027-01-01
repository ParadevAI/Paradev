import { afterAll, afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const Nothing = () => null;
const params = { id: "ws-1", session: "chat-1", turn: "turn-1" };

mockNative({
	"expo-router": {
		Stack: { Screen: Nothing },
		useLocalSearchParams: () => params,
		useRouter: () => ({ back: () => {} }),
	},
	"@react-native-async-storage/async-storage": {
		default: { getItem: async () => null, setItem: async () => {} },
	},
	"@/lib/chat": {
		getChatTransport: () => ({
			getTurnChanges: async () => {
				throw new Error("offline");
			},
		}),
	},
	"@/lib/host-service/client": { getHostServiceClientByUrl: Nothing },
	[`${SCREEN}/hooks/useWorkspaceHostUrl`]: {
		useWorkspaceHostUrl: () => ({
			hostUrl: "https://relay.test/hosts/a",
			isResolving: false,
			retryHost: async () => {},
		}),
	},
	"@/screens/(authenticated)/components/PressableScale": {
		PressableScale: Nothing,
	},
});
const { cleanup, render } = await import("@testing-library/react");
const { JumpToFileSheet } = await import("./JumpToFileSheet");
afterEach(cleanup);

test("changes that are loading or failed to load are not called empty", async () => {
	const client = new QueryClient({
		defaultOptions: { queries: { retryDelay: 0 } },
	});
	const view = render(
		<QueryClientProvider client={client}>
			<JumpToFileSheet />
		</QueryClientProvider>,
	);
	expect(view.queryByText("No changed files.")).toBeNull();
	expect(await view.findByText("Could not load the changes.")).not.toBeNull();
	expect(view.queryByText("No changed files.")).toBeNull();
});
