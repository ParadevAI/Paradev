import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, type ReactNode, useSyncExternalStore } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { HunkSegment } from "./utils/buildListItems";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const TURN = { id: "ws-1", session: "chat-1", turn: "turn-1" };
const FILE = {
	path: "src/a.ts",
	status: "modified",
	additions: 3,
	deletions: 1,
};
const Nothing = () => null;
const Group = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

const Pressable = ({
	children,
	accessibilityLabel,
	onPress,
}: {
	children?: ReactNode;
	accessibilityLabel?: string;
	onPress?: () => void;
}) => (
	<button type="button" aria-label={accessibilityLabel} onClick={onPress}>
		{children}
	</button>
);

let params: Record<string, string | undefined> = TURN;
let newContents = "";
const paramReaders = new Set<() => void>();
const router = {
	push: () => {},
	setParams: (next: Record<string, string | undefined>) => {
		params = { ...params, ...next };
		for (const read of paramReaders) read();
	},
};

mockNative({
	"expo-router": {
		Stack: { Screen: Nothing, Title: Nothing },
		useLocalSearchParams: () =>
			useSyncExternalStore(
				(read) => {
					paramReaders.add(read);
					return () => paramReaders.delete(read);
				},
				() => params,
			),
		useRouter: () => router,
	},
	"@react-native-async-storage/async-storage": {
		default: {
			getItem: async () => null,
			setItem: async () => {},
			removeItem: async () => {},
		},
	},
	"react-native-safe-area-context": {
		SafeAreaView: Group,
		useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
	},
	"@superset/i18n/react": { useFormat: () => ({ formatNumber: String }) },
	"@/components/ai-elements/code-block": { tokenizeCode: async () => [] },
	[`${SCREEN}/files-changed/components/HunkSegmentCell`]: {
		HunkSegmentCell: ({ segment }: { segment: HunkSegment }) => (
			<pre>{segment.lines.map((line) => line.text).join(" ")}</pre>
		),
	},
	[`${SCREEN}/files-changed/components/AnimatedCellContainer`]: {
		AnimatedCellContainer: Nothing,
		CellTransitionsContext: createContext(false),
	},
	[`${SCREEN}/hooks/useWorkspacePullRequest`]: {
		useWorkspacePullRequest: () => null,
	},
	"@/screens/(authenticated)/components/ToolbarAnchor": {
		ToolbarAnchor: Nothing,
		anchorOf: Nothing,
	},
	"@/screens/(authenticated)/components/PressableScale": {
		PressableScale: Pressable,
	},
	"@/components/ui/dropdown-menu": {
		DropdownMenu: Group,
		DropdownMenuContent: Group,
		DropdownMenuItem: Group,
		DropdownMenuTrigger: Group,
	},
	"@/lib/chat": {
		getChatTransport: () => ({
			getTurnChanges: async () => ({
				before: "before",
				after: "after",
				files: [FILE],
			}),
		}),
	},
	"@/lib/env": { env: { EXPO_PUBLIC_WEB_URL: "https://app.test" } },
	"@/lib/posthog": { posthog: { capture: Nothing } },
	"@/lib/host-service/client": {
		getHostServiceClientByUrl: () => ({
			git: {
				getStatus: {
					query: async () => ({
						againstBase: [],
						staged: [],
						unstaged: [FILE],
					}),
				},
				getDiff: {
					query: async () => ({
						oldFile: { contents: "old" },
						newFile: { contents: newContents },
					}),
				},
			},
		}),
	},
	"@/hooks/useWorkspaceHost": {
		useWorkspaceHost: () => ({ workspace: null }),
	},
	[`${SCREEN}/hooks/useWorkspaceHostUrl`]: {
		useWorkspaceHostUrl: () => ({
			hostUrl: "https://relay.test/hosts/a",
			isResolving: false,
			retryHost: async () => {},
		}),
	},
});
const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { FilesChangedScreen } = await import("./FilesChangedScreen");

beforeEach(() => {
	params = TURN;
	newContents = "new";
});
afterEach(cleanup);

const open = (client = new QueryClient()) =>
	render(
		<QueryClientProvider client={client}>
			<FilesChangedScreen />
		</QueryClientProvider>,
	);

test("a file marked viewed in a turn is open and not viewed in all changes", async () => {
	const view = open();
	fireEvent.click(await view.findByLabelText("Mark as viewed"));
	expect(view.queryByLabelText("Mark as not viewed")).not.toBeNull();
	fireEvent.click(view.getByText("src/a.ts"));

	fireEvent.click(view.getByLabelText("Show all changes"));
	expect(await view.findByLabelText("Mark as viewed")).not.toBeNull();
	expect(await view.findByText("old new")).not.toBeNull();
});

test("only the list of all changes offers to delete a file", async () => {
	const view = open();
	await view.findByText("View file");
	expect(view.queryByText("Delete file")).toBeNull();

	fireEvent.click(view.getByLabelText("Show all changes"));
	expect(await view.findByText("Delete file")).not.toBeNull();
});

test("opening again shows an edit that kept the line counts", async () => {
	params = { id: "ws-1" };
	const client = new QueryClient();
	const first = open(client);
	await first.findByText("old new");
	first.unmount();

	newContents = "newer";
	expect(await open(client).findByText("old newer")).not.toBeNull();
});
