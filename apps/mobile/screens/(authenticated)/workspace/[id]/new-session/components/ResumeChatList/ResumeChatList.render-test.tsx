import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const screen = { hostUrl: null as string | null, focused: true };
const opened: string[] = [];
let created: { resolve: () => void; reject: (error: Error) => void }[] = [];

mockNative({
	"@expo/vector-icons/Ionicons": { default: () => null },
	"@/components/ui/input": { Input: () => null },
	"@/screens/(authenticated)/(home)/new-session/agent": {
		AgentMark: () => null,
	},
	"expo-crypto": { randomUUID: () => "command-1" },
	"expo-router": {
		Stack: { Screen: () => null },
		useLocalSearchParams: () => ({ id: "workspace-1" }),
		useNavigation: () => ({ isFocused: () => screen.focused }),
		useRouter: () => ({
			back: () => {},
			dismissTo: (href: string) => opened.push(href),
		}),
	},
	"@/hooks/useWorkspaceHost": {
		useWorkspaceHost: () => ({ host: null, cloud: null }),
	},
	"@/screens/(authenticated)/workspace/[id]/hooks/useWorkspaceHostUrl": {
		useWorkspaceHostUrl: () => ({
			hostUrl: screen.hostUrl,
			isResolving: false,
			retryHost: async () => {},
		}),
	},
	"@/screens/(authenticated)/hooks/useHostAgentConfigs": {
		useHostAgentConfigs: () => ({
			data: [],
			isPending: false,
			isError: false,
			refetch: () => {},
		}),
	},
	"@/screens/(authenticated)/hooks/useAcpChatEnabled": {
		userSettingsQuery: () => ({
			queryKey: ["settings"],
			queryFn: async () => ({ experimentalChat: false }),
		}),
	},
	"@/screens/(authenticated)/(home)/home/hooks/useHostTerminals": {
		getHostTerminalsQueryKey: () => [],
	},
	"@/lib/host-service/client": { getHostServiceClientByUrl: () => ({}) },
	"@/screens/(authenticated)/workspace/[id]/utils/openDesktopChatTab": {
		openDesktopChatTab: () => {},
	},
	"@/lib/auth/client": { useSession: () => ({ data: null }) },
	"@/lib/chat": {
		getChatTransport: () => ({
			listSessions: async () => [
				{
					sessionId: "saved-1",
					harness: "claude-acp",
					harnessSessionId: "native-1",
					agentConfigId: null,
					title: "Fix the login redirect",
					updatedAt: 0,
					live: false,
				},
			],
			getSession: async () => ({ live: false }),
			closeSession: async () => {},
			createSession: () =>
				new Promise((resolve, reject) => {
					created.push({
						resolve: () => resolve({ sessionId: "resumed-1" }),
						reject,
					});
				}),
		}),
	},
});
const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { ResumeChatList } = await import("./ResumeChatList");

beforeEach(() => {
	screen.hostUrl = "http://host";
	screen.focused = true;
	opened.length = 0;
	alerts.length = 0;
	created = [];
});
afterEach(cleanup);

const show = () =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ResumeChatList />
		</QueryClientProvider>,
	);

test("a double tap resumes the chat once and opens it", async () => {
	const view = show();
	const row = await view.findByRole("button", { name: /Fix the login/ });
	act(() => {
		row.click();
		row.click();
	});
	await waitFor(() => expect(created).toHaveLength(1));
	await act(async () => created[0]?.resolve());
	expect(opened).toEqual([
		"/(authenticated)/workspace/workspace-1?tab=resumed-1",
	]);
	expect(created).toHaveLength(1);
});

test("a chat that resumes after the sheet was closed does not take over the screen", async () => {
	const view = show();
	fireEvent.click(await view.findByRole("button", { name: /Fix the login/ }));
	await waitFor(() => expect(created).toHaveLength(1));
	screen.focused = false;
	await act(async () => created[0]?.resolve());
	expect(opened).toEqual([]);
});

test("a chat that will not resume says why and can be tried again", async () => {
	const view = show();
	const row = await view.findByRole("button", { name: /Fix the login/ });
	fireEvent.click(row);
	await waitFor(() => expect(created).toHaveLength(1));
	await act(async () => created[0]?.reject(new Error("agent exited")));
	expect(alerts).toEqual([["Could not resume the chat", "agent exited"]]);
	fireEvent.click(row);
	await waitFor(() => expect(created).toHaveLength(2));
});

test("an unreachable host offers a retry and does not say there are no chats", () => {
	screen.hostUrl = null;
	const view = show();
	view.getByText("Could not reach this workspace's machine");
	view.getByRole("button", { name: "Try again" });
	expect(view.queryByText("No chats found")).toBeNull();
});
