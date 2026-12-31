import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({ "expo-crypto": { randomUUID: () => "command" } });

const reports: object[] = [];
const report = (progress: object) => reports.push(progress);
const recheck = () => {};
const holdReplacement = async () => {};
const stoppedChat = {
	live: false,
	session: { harness: "claude", harnessSessionId: "agent", closedByUser: true },
};

mock.module("@/lib/chat", () => ({ getChatTransport: () => ({}) }));
mock.module("@/lib/errors", () => ({ errorCopy: String }));
mock.module("../../../hooks/useChatOpenTelemetry", () => ({
	useChatOpenReport: () => report,
}));
mock.module("../../../utils/resumeChat", () => ({
	resumeChat: async () => "replacement",
}));
mock.module("./hooks/useReplacementHold", () => ({
	useReplacementHold: () => holdReplacement,
}));
mock.module("./hooks/useChatLiveness", () => ({
	useChatLiveness: () => ({
		check: stoppedChat,
		checking: false,
		checkedAt: 0,
		recheck,
		read: undefined,
	}),
}));
mock.module("../../../components/ChatSessionView", () => ({
	ChatSessionView: ({
		notice,
	}: {
		notice?: { action?: string; onRetry?: () => void };
	}) =>
		notice ? (
			<button type="button" onClick={notice.onRetry}>
				{notice.action}
			</button>
		) : null,
}));

const { act, cleanup, fireEvent, render } = await import(
	"@testing-library/react"
);
const { ChatPane } = await import("./ChatPane");
afterEach(cleanup);

test("a resumed chat does not show as stopped again while its replacement opens", async () => {
	let opened = () => {};
	const onReplaced = mock(
		() =>
			new Promise<void>((resolve) => {
				opened = resolve;
			}),
	);
	const props = {
		sessionId: "stopped",
		workspaceId: "workspace",
		host: null,
		hostUrl: "http://host",
		onReplaced,
		onQueuePrompt: () => {},
		onStartNew: () => {},
	} as unknown as Parameters<typeof ChatPane>[0];
	const view = render(<ChatPane {...props} />);
	reports.length = 0;
	await act(async () => {
		fireEvent.click(view.getByText("Resume"));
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
