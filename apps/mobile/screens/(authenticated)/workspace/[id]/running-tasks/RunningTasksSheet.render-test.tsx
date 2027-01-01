import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import type {
	SessionClient,
	SessionSubscribeOptions,
} from "@superset/chat/client";
import type { BackgroundTask, SessionState } from "@superset/chat/protocol";
import { alerts, mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

const SCREEN = "@/screens/(authenticated)/workspace/[id]";
const HOST = { organizationId: "org", machineId: "mac" };

const devServer: BackgroundTask = {
	id: "t1",
	kind: "process",
	name: "bun run dev",
	startedAtMs: 1,
	canStop: true,
};

let session = "chat-1";
let tasks: BackgroundTask[] = [];
let getSession: () => Promise<unknown>;
let stop: (taskId: string) => Promise<boolean>;
let stream: SessionSubscribeOptions;
let opened: unknown[] = [];
let closed = 0;
let wentBack = 0;

const state = (backgroundTasks: BackgroundTask[]): SessionState => ({
	status: "running",
	harness: "claude",
	backgroundTasks,
});
const cursor = (seq: number) => ({ epoch: "e1", seq });

const router = { back: () => (wentBack += 1), canGoBack: () => true };

mockNative({
	"expo-router": {
		Stack: { Screen: () => null },
		useFocusEffect: () => {},
		useIsFocused: () => true,
		useLocalSearchParams: () => ({ id: "ws-1", session }),
		useRouter: () => router,
	},
	"@/hooks/useWorkspaceHost": { useWorkspaceHost: () => ({ host: HOST }) },
	[`${SCREEN}/hooks/useWorkspaceHostUrl`]: {
		useWorkspaceHostUrl: () => ({
			hostUrl: "https://relay.test/hosts/a",
			isResolving: false,
			retryHost: async () => {},
		}),
	},
	"@/screens/(authenticated)/hooks/useMinuteClock": {
		useMinuteClock: () => 120_001,
	},
	"@/lib/chat": {
		createChatSessionClient: (options: { sessionId: string }) => {
			opened.push(options);
			return {
				sessionId: options.sessionId,
				getSession: () => getSession(),
				getOutline: async () => ({
					ok: true,
					outline: {
						session: state(tasks),
						turns: [],
						items: [],
						cursor: cursor(1),
					},
				}),
				subscribe: (options: SessionSubscribeOptions) => {
					stream = options;
					return { close: () => {} };
				},
				stopBackgroundTask: (taskId: string) => stop(taskId),
				close: () => {
					closed += 1;
				},
			} as unknown as SessionClient;
		},
	},
});
const { act, cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { RunningTasksSheet } = await import("./RunningTasksSheet");

beforeEach(() => {
	session = "chat-1";
	tasks = [devServer];
	getSession = async () => ({ session: null, cursor: cursor(1) });
	stop = async () => true;
	opened = [];
	closed = 0;
	wentBack = 0;
	alerts.length = 0;
});
afterEach(cleanup);

async function pressStop() {
	const view = render(<RunningTasksSheet />);
	fireEvent.click(await view.findByText("Stop"));
	await waitFor(() => expect(alerts).toHaveLength(1));
}

test("the sheet reads the tasks from the chat it was opened for", async () => {
	const view = render(<RunningTasksSheet />);
	expect(view.queryByRole("progressbar")).not.toBeNull();
	await view.findByText("bun run dev");
	expect(view.queryByText("2m")).not.toBeNull();
	expect(opened).toEqual([
		{
			sessionId: "chat-1",
			host: HOST,
			hostUrl: "https://relay.test/hosts/a",
		},
	]);
	view.unmount();
	expect(closed).toBe(1);
});

test("the sheet closes when the chat says its last task ended", async () => {
	const view = render(<RunningTasksSheet />);
	await view.findByText("bun run dev");
	expect(wentBack).toBe(0);
	act(() =>
		stream.onEnvelope({
			v: 3,
			sessionId: "chat-1",
			cursor: cursor(2),
			at: 1,
			event: { type: "session", session: state([]) },
		} as unknown as Parameters<SessionSubscribeOptions["onEnvelope"]>[0]),
	);
	await waitFor(() => expect(wentBack).toBe(1));
});

test("tasks remembered from an earlier open cannot be stopped until the chat has loaded", async () => {
	session = "chat-3";
	const view = render(<RunningTasksSheet />);
	await view.findByText("Stop");
	view.unmount();
	const box = Promise.withResolvers<unknown>();
	getSession = () => box.promise;
	const reopened = render(<RunningTasksSheet />);
	await reopened.findByText("bun run dev");
	expect(reopened.queryByText("Stop")).toBeNull();

	box.resolve({ session: null, cursor: cursor(1) });
	await reopened.findByText("Stop");
});

test("a refused stop says so at once, with no cause", async () => {
	stop = async () => false;
	await pressStop();
	expect(alerts).toEqual([["Couldn't stop the background task"]]);
});

test("a stop that cannot reach the host gives no cause either", async () => {
	stop = () => Promise.reject(new Error("Host is not online"));
	await pressStop();
	expect(alerts).toEqual([["Couldn't stop the background task"]]);
});

test("a chat that cannot be read says so, and trying again reads it at once", async () => {
	session = "chat-2";
	let reads = 0;
	getSession = () => {
		reads += 1;
		return Promise.reject(new Error("Host is not online"));
	};
	const view = render(<RunningTasksSheet />);
	const retry = await view.findByText("Try again");
	expect(view.queryByText("Could not load the running tasks.")).not.toBeNull();
	const before = reads;
	getSession = async () => {
		reads += 1;
		return { session: null, cursor: cursor(1) };
	};
	fireEvent.click(retry);
	expect(reads).toBe(before + 1);
	await view.findByText("bun run dev");
});
