import { afterAll, afterEach, expect, mock, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const PANE = `${SCREEN}/WorkspaceScreen/components/ChatPane`;

const reports: object[] = [];
const report = (progress: object) => reports.push(progress);
const holdReplacement = async () => {};
let checks: { signal?: AbortSignal }[] = [];
let answer: Promise<unknown>;
let stream: SessionSubscribeOptions;
let held: boolean | undefined;

mockNative({
	"expo-crypto": { randomUUID: () => "command" },
	"@/lib/errors": { errorCopy: String },
	"@/lib/chat": {
		getChatTransport: () => transport,
		createChatSessionClient: ({ sessionId }: { sessionId: string }) =>
			({
				sessionId,
				getSession: async () => ({ session: null, cursor: null }),
				getOutline: async () => ({
					ok: true,
					outline: { session: null, turns: [], items: [], cursor: null },
				}),
				subscribe: (options: SessionSubscribeOptions) => {
					stream = options;
					return { close: () => {} };
				},
				close: () => {},
			}) as unknown as SessionClient,
	},
	[`${SCREEN}/hooks/useChatOpenTelemetry`]: {
		useChatOpenReport: () => report,
	},
	[`${SCREEN}/utils/resumeChat`]: { resumeChat: async () => "replacement" },
	[`${PANE}/hooks/useReplacementHold`]: {
		useReplacementHold: () => holdReplacement,
	},
	[`${SCREEN}/components/ChatSessionView`]: {
		ChatSessionView: ({
			holdPendingPrompts,
			notice,
		}: {
			holdPendingPrompts: boolean;
			notice?: { action?: string; onRetry?: () => void };
		}) => {
			held = holdPendingPrompts;
			return notice ? (
				<button type="button" onClick={notice.onRetry}>
					{notice.action}
				</button>
			) : null;
		},
	},
});
const transport = {
	getSession: (_input: unknown, options: { signal?: AbortSignal }) => {
		checks.push(options);
		return answer;
	},
};
const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { ChatPane } = await import("./ChatPane");
afterEach(() => {
	cleanup();
	checks = [];
});

const withQueries = (pane: ReactNode) => (
	<QueryClientProvider client={new QueryClient()}>{pane}</QueryClientProvider>
);

test("a resumed chat does not show as stopped again while its replacement opens", async () => {
	answer = Promise.resolve({
		live: false,
		session: {
			harness: "claude",
			harnessSessionId: "agent",
			closedByUser: true,
		},
	});
	let opened = () => {};
	const onReplaced = mock(
		() =>
			new Promise<void>((resolve) => {
				opened = resolve;
			}),
	);
	const view = render(
		withQueries(
			<ChatPane
				cloud={false}
				host={{ organizationId: "org", machineId: "mac" }}
				hostUrl="https://relay.test/hosts/a"
				onOpenSession={() => {}}
				onPendingPromptsSent={() => {}}
				onQueuePrompt={() => {}}
				onReplaced={onReplaced}
				onStartNew={() => {}}
				pendingPrompts={[]}
				sessionId="stopped"
				workspaceId="ws-1"
			/>,
		),
	);
	const resume = await view.findByText("Resume");
	reports.length = 0;
	await act(async () => {
		fireEvent.click(resume);
	});

	expect(onReplaced).toHaveBeenCalledTimes(1);
	expect(view.queryByText("Resume")).toBeNull();
	expect(reports).toEqual([
		{ resumed: true },
		{ promptsHeld: true, stopped: false },
	]);
	await act(async () => opened());
	expect(view.queryByText("Resume")).not.toBeNull();
});

test("a stream that opens again after a drop asks the host about the chat again", async () => {
	answer = Promise.resolve({
		live: true,
		session: { harness: "claude", harnessSessionId: "h1" },
	});
	render(
		withQueries(
			<ChatPane
				cloud={false}
				host={{ organizationId: "org", machineId: "mac" }}
				hostUrl="https://relay.test/hosts/a"
				onOpenSession={() => {}}
				onPendingPromptsSent={() => {}}
				onQueuePrompt={() => {}}
				onReplaced={async () => {}}
				onStartNew={() => {}}
				pendingPrompts={[]}
				sessionId="chat-1"
				workspaceId="ws-1"
			/>,
		),
	);
	await waitFor(() => expect(stream).toBeDefined());
	act(() => stream.onStatusChange?.("open"));
	await waitFor(() => expect(held).toBe(false));
	expect(checks).toEqual([{ signal: expect.any(AbortSignal) }]);

	answer = new Promise(() => {});
	act(() => stream.onStatusChange?.("closed"));
	expect(held).toBe(false);
	act(() => stream.onStatusChange?.("open"));
	await waitFor(() => expect(checks).toHaveLength(2));
	expect(held).toBe(true);
});
