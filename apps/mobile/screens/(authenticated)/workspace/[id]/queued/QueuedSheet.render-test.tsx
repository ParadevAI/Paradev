import { afterAll, expect, test } from "bun:test";
import type { UserMessage } from "@superset/chat/protocol";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

let closed = 0;
mockNative({
	"@/components/ui/icon": { Icon: () => null },
	"@/components/ui/textarea": {
		Textarea: ({
			value,
			onChangeText,
		}: {
			value: string;
			onChangeText: (text: string) => void;
		}) => (
			<textarea
				onChange={(event) => onChangeText(event.target.value)}
				value={value}
			/>
		),
	},
	"expo-router": {
		Stack: { Screen: () => null },
		useLocalSearchParams: () => ({ session: "session-1" }),
		useRouter: () => ({ canGoBack: () => true, back: () => closed++ }),
	},
	"expo-router/react-navigation": { useHeaderHeight: () => 58 },
});
const { act, fireEvent, render } = await import("@testing-library/react");
const { useActiveChatStore } = await import("../stores/activeChatStore");
const { QueuedSheet } = await import("./QueuedSheet");

const PROMPT: UserMessage = {
	id: "prompt-1",
	kind: "user_message",
	startedAtMs: 1,
	queued: true,
	content: [{ type: "text", text: "Fix the build" }],
};

const publishQueue = (queued: UserMessage[]) =>
	useActiveChatStore.getState().publish("session-1", {
		modes: [],
		currentModeId: undefined,
		configOptions: [],
		running: true,
		queued,
		queuePaused: false,
		queuePausedByLimit: false,
		queuePausedByShutdown: false,
		queuePausedByRecovery: false,
		queueControls: true,
		selectMode: () => {},
		selectConfigOption: () => {},
		stop: () => {},
		steerQueued: () => {},
		removeQueued: () => {},
		updateQueued: async () => false,
		clearQueued: () => {},
		resumeQueue: () => {},
	});

test("text typed into a message stays on screen when the agent takes that message", () => {
	publishQueue([PROMPT]);
	const view = render(<QueuedSheet />);
	fireEvent.click(view.getByRole("button", { name: "Edit queued message" }));
	fireEvent.change(view.getByRole("textbox"), {
		target: { value: "Fix the build and the tests" },
	});

	act(() => publishQueue([]));
	expect(view.getByRole<HTMLTextAreaElement>("textbox").value).toBe(
		"Fix the build and the tests",
	);
	expect(view.queryByRole("button", { name: "Clear all" })).toBeNull();
	expect(closed).toBe(0);

	fireEvent.click(view.getByRole("button", { name: "Cancel" }));
	expect(closed).toBe(1);
});
