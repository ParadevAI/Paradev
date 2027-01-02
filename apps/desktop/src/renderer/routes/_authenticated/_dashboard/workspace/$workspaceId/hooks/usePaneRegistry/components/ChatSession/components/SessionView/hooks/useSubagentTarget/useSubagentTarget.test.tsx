import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { SteerSubagentResult } from "@superset/chat/client";
import type { SessionSnapshot } from "@superset/chat/core";
import type {
	Item,
	ToolCall,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import type { ComposerDraft } from "@superset/chat-ui/PromptInput";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useComposerDraft } from "../../../Composer/hooks/useComposerDraft";
import { useSubagentTarget } from "./useSubagentTarget";

const textDraft = (text: string): ComposerDraft => ({
	segments: [{ type: "text", text }],
	attachments: [],
});

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const explore: ToolCall = {
	id: "subagent:c1",
	kind: "tool_call",
	title: "Explore",
	toolKind: "think",
	toolName: "subagent",
	status: "running",
	content: [],
	startedAtMs: 1,
	subagent: true,
	subagentStatus: "running",
	canSteer: true,
	canStop: true,
	canBackground: false,
};

const typed: UserContent[] = [{ type: "text", text: "Skip the tests" }];

function withItems(...items: Item[]): SessionSnapshot["items"] {
	return new Map(items.map((item) => [item.id, { item, turnId: "t1" }]));
}

function itemsOf(item: ToolCall): SessionSnapshot["items"] {
	return new Map([[item.id, { item, turnId: "t1" }]]);
}

function renderTarget(item: ToolCall, result: SteerSubagentResult = "steered") {
	const steerSubagent = mock(
		async (_taskId: string, _content: UserContent[]) => result,
	);
	const sendPrompt = mock((_content: UserContent[]) => {});
	const stopTask = mock((_taskId: string) => {});
	const onUnsent = mock((_content: UserContent[], _draftKey: string) => {});
	const hook = renderHook(() =>
		useSubagentTarget({
			client: { steerSubagent },
			draftKey: "chat-v3-draft:t1",
			focusedId: item.id,
			items: itemsOf(item),
			onSend: sendPrompt,
			onStop: stopTask,
			onUnsent,
		}),
	);
	return { hook, steerSubagent, sendPrompt, stopTask, onUnsent };
}

test("typing while focused messages the subagent", async () => {
	const { hook, steerSubagent, sendPrompt } = renderTarget(explore);
	expect(hook.result.current.target?.name).toBe("Explore");
	expect(hook.result.current.target?.disabledReason).toBeUndefined();
	await act(async () => {
		await hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(steerSubagent).toHaveBeenCalledWith("subagent:c1", typed);
	expect(sendPrompt).not.toHaveBeenCalled();
});

test("an idle subagent's composer is enabled", () => {
	const { hook } = renderTarget({
		...explore,
		status: "completed",
		subagentStatus: "idle",
		canStop: false,
	});
	expect(hook.result.current.target?.disabledReason).toBeUndefined();
	expect(hook.result.current.target?.onStop).toBeUndefined();
});

test("a stopped or failed subagent disables the composer with the reason", () => {
	const stopped = renderTarget({
		...explore,
		status: "canceled",
		subagentStatus: "stopped",
		canSteer: false,
		canStop: false,
	});
	expect(stopped.hook.result.current.target?.disabledReason).toBe(
		"This subagent stopped",
	);
	expect(stopped.hook.result.current.target?.blockedBy).toBe("stopped");
	const failed = renderTarget({
		...explore,
		status: "failed",
		subagentStatus: "failed",
		canSteer: false,
		canStop: false,
	});
	expect(failed.hook.result.current.target?.disabledReason).toBe(
		"This subagent failed",
	);
	expect(failed.hook.result.current.target?.blockedBy).toBe("failed");
	const resumable = renderTarget({
		...explore,
		status: "failed",
		subagentStatus: "failed",
		canSteer: true,
		canStop: false,
	});
	expect(resumable.hook.result.current.target?.disabledReason).toBeUndefined();
	expect(resumable.hook.result.current.target?.blockedBy).toBeUndefined();
});

test("a subagent without controls can't be messaged", () => {
	const {
		subagentStatus: _status,
		canSteer: _steer,
		canStop: _stop,
		canBackground: _background,
		...claudeTask
	} = explore;
	const { hook } = renderTarget(claudeTask);
	expect(hook.result.current.target?.disabledReason).toBe(
		"This subagent can't be messaged",
	);
	expect(hook.result.current.target?.blockedBy).toBe("agent");
	expect(hook.result.current.target?.onStop).toBeUndefined();
});

test("a blocked reason leaves the name to the chip, so a long name cannot push it out", () => {
	const title =
		"Audit the reconciliation of interrupted agent runs after host service restarts";
	for (const status of ["canceled", "failed", "running"] as const) {
		const { hook } = renderTarget({
			...explore,
			title,
			status,
			subagentStatus: status === "canceled" ? "stopped" : status,
			canSteer: false,
			canStop: false,
		});
		expect(hook.result.current.target?.name).toBe(title);
		expect(hook.result.current.target?.disabledReason).toStartWith(
			"This subagent",
		);
	}
});

test("a finished subagent without controls is not blamed on the agent", () => {
	const {
		subagentStatus: _status,
		canSteer: _steer,
		canStop: _stop,
		canBackground: _background,
		...finished
	} = explore;
	const { hook } = renderTarget({ ...finished, status: "completed" });
	expect(hook.result.current.target?.blockedBy).toBe("ended");
});

test("stop reads the item and stops its task", () => {
	const { hook, stopTask } = renderTarget(explore);
	act(() => hook.result.current.target?.onStop?.());
	expect(stopTask).toHaveBeenCalledWith("subagent:c1");
});

test("a host too old to message subagents gives the text back and says so", async () => {
	const { hook, onUnsent } = renderTarget(explore, "unsupported");
	await act(async () => {
		await hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(onUnsent).toHaveBeenCalledWith(typed, "chat-v3-draft:t1");
	expect(hook.result.current.target?.disabledReason).toBe(
		"Update this host to message subagents",
	);
	expect(hook.result.current.target?.blockedBy).toBe("host");
});

test("a refused steer gives the text back where it can still be sent", async () => {
	const live = renderTarget(explore, "finished");
	await act(async () => {
		await live.hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(live.onUnsent).toHaveBeenCalledWith(
		typed,
		`chat-v3-draft:t1:subagent:${explore.id}`,
	);

	const ended = renderTarget({ ...explore, canSteer: false }, "finished");
	await act(async () => {
		await ended.hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(ended.onUnsent).toHaveBeenCalledWith(typed, "chat-v3-draft:t1");
});

test("a steer that fails after the host refused steering goes back to the main chat", async () => {
	const replies: Array<(result: SteerSubagentResult) => void> = [];
	const steerSubagent = mock(
		(_taskId: string, _content: UserContent[]) =>
			new Promise<SteerSubagentResult>((resolve) => replies.push(resolve)),
	);
	const onUnsent = mock((_content: UserContent[], _draftKey: string) => {});
	const hook = renderHook(() =>
		useSubagentTarget({
			client: { steerSubagent },
			draftKey: "chat-v3-draft:t1",
			focusedId: explore.id,
			items: itemsOf(explore),
			onSend: () => {},
			onStop: () => {},
			onUnsent,
		}),
	);
	const send = hook.result.current.onSend;
	const options = { steer: false, draft: textDraft("") };
	let first: unknown;
	let second: unknown;
	act(() => {
		first = send(typed, options);
		second = send(typed, options);
	});
	await act(async () => {
		replies[0]?.("unsupported");
		await first;
		replies[1]?.("finished");
		await second;
	});
	expect(onUnsent.mock.calls.map(([, key]) => key)).toEqual([
		"chat-v3-draft:t1",
		"chat-v3-draft:t1",
	]);
});

test("drafts are kept per target", () => {
	const hook = renderHook(
		({ focusedId }: { focusedId: string | null }) => {
			const target = useSubagentTarget({
				client: { steerSubagent: async () => "steered" },
				draftKey: "chat-v3-draft:t1",
				focusedId,
				items: itemsOf(explore),
				onSend: () => {},
				onStop: () => {},
				onUnsent: () => {},
			});
			return useComposerDraft(target.draftKey, target.target === undefined);
		},
		{ initialProps: { focusedId: null as string | null } },
	);
	act(() => hook.result.current.onDraftChange(textDraft("for the main agent")));

	hook.rerender({ focusedId: "subagent:c1" });
	expect(hook.result.current.storedDraft).toBeUndefined();
	act(() => hook.result.current.onDraftChange(textDraft("for Explore")));

	hook.rerender({ focusedId: null });
	expect(hook.result.current.storedDraft).toEqual(
		textDraft("for the main agent"),
	);

	hook.rerender({ focusedId: "subagent:c1" });
	expect(hook.result.current.storedDraft).toEqual(textDraft("for Explore"));
	expect(
		Object.keys(window.localStorage).filter((key) => key.includes("subagent")),
	).toEqual([]);
});

test("a message shows as queued until the subagent's echo of it arrives", async () => {
	let settle: (result: SteerSubagentResult) => void = () => {};
	const steerSubagent = mock(
		(_taskId: string, _content: UserContent[]) =>
			new Promise<SteerSubagentResult>((resolve) => {
				settle = resolve;
			}),
	);
	const earlier: UserMessage = {
		id: "sub:c1:user_message:u0",
		kind: "user_message",
		parentItemId: "subagent:c1",
		content: typed,
		startedAtMs: 2,
	};
	const hook = renderHook(
		({ items }: { items: SessionSnapshot["items"] }) =>
			useSubagentTarget({
				client: { steerSubagent },
				draftKey: "chat-v3-draft:t1",
				focusedId: explore.id,
				items,
				onSend: () => {},
				onStop: () => {},
				onUnsent: () => {},
			}),
		{ initialProps: { items: withItems(explore, earlier) } },
	);
	let sent: Promise<unknown> = Promise.resolve();
	act(() => {
		sent = Promise.resolve(
			hook.result.current.onSend(typed, { steer: false, draft: textDraft("") }),
		);
	});
	expect(hook.result.current.queued.map((entry) => entry.content)).toEqual([
		typed,
	]);
	await act(async () => {
		settle("steered");
		await sent;
	});
	expect(hook.result.current.queued).toHaveLength(1);

	hook.rerender({
		items: withItems(explore, earlier, {
			...earlier,
			id: "sub:c1:user_message:u1",
			startedAtMs: 3,
		}),
	});
	expect(hook.result.current.queued).toEqual([]);
});

test("one echo that carries two queued messages clears both", async () => {
	const steerSubagent = mock(
		async (_taskId: string, _content: UserContent[]) =>
			"steered" as SteerSubagentResult,
	);
	const first: UserContent[] = [{ type: "text", text: "check the tests" }];
	const second: UserContent[] = [{ type: "text", text: "and the docs" }];
	const hook = renderHook(
		({ items }: { items: SessionSnapshot["items"] }) =>
			useSubagentTarget({
				client: { steerSubagent },
				draftKey: "chat-v3-draft:t1",
				focusedId: explore.id,
				items,
				onSend: () => {},
				onStop: () => {},
				onUnsent: () => {},
			}),
		{ initialProps: { items: withItems(explore) } },
	);
	await act(async () => {
		await hook.result.current.onSend(first, {
			steer: false,
			draft: textDraft(""),
		});
		await hook.result.current.onSend(second, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(hook.result.current.queued).toHaveLength(2);

	hook.rerender({
		items: withItems(explore, {
			id: "sub:c1:user_message:u1",
			kind: "user_message",
			parentItemId: "subagent:c1",
			content: [{ type: "text", text: "check the tests\n\nand the docs" }],
			startedAtMs: 3,
		}),
	});
	expect(hook.result.current.queued).toEqual([]);
});

test("a message the subagent did not take leaves the queue", async () => {
	const steerSubagent = mock(
		async (_taskId: string, _content: UserContent[]) => {
			throw new Error("socket closed");
		},
	);
	const onUnsent = mock((_content: UserContent[], _draftKey: string) => {});
	const hook = renderHook(() =>
		useSubagentTarget({
			client: { steerSubagent },
			draftKey: "chat-v3-draft:t1",
			focusedId: explore.id,
			items: itemsOf(explore),
			onSend: () => {},
			onStop: () => {},
			onUnsent,
		}),
	);
	await act(async () => {
		await hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(hook.result.current.queued).toEqual([]);
	expect(onUnsent).toHaveBeenCalledTimes(1);
});

test("reconnecting with a new client clears hostCannotSteer", async () => {
	const oldClient = {
		steerSubagent: mock(
			async (_taskId: string, _content: UserContent[]) =>
				"unsupported" as SteerSubagentResult,
		),
	};
	const newClient = {
		steerSubagent: mock(
			async (_taskId: string, _content: UserContent[]) =>
				"steered" as SteerSubagentResult,
		),
	};
	const hook = renderHook(
		({ client }) =>
			useSubagentTarget({
				client,
				draftKey: "chat-v3-draft:t1",
				focusedId: explore.id,
				items: itemsOf(explore),
				onSend: () => {},
				onStop: () => {},
				onUnsent: () => {},
			}),
		{ initialProps: { client: oldClient } },
	);

	await act(async () => {
		await hook.result.current.onSend(typed, {
			steer: false,
			draft: textDraft(""),
		});
	});
	expect(hook.result.current.target?.blockedBy).toBe("host");

	hook.rerender({ client: newClient });
	expect(hook.result.current.target?.blockedBy).toBeUndefined();
	expect(hook.result.current.target?.disabledReason).toBeUndefined();
});

function renderReconnect() {
	const connect = () => {
		const settle: {
			resolve: (result: SteerSubagentResult) => void;
			reject: (error: Error) => void;
		}[] = [];
		const steerSubagent = mock(
			(_taskId: string, _content: UserContent[]) =>
				new Promise<SteerSubagentResult>((resolve, reject) => {
					settle.push({ resolve, reject });
				}),
		);
		return { client: { steerSubagent }, settle };
	};
	const old = connect();
	const active = connect();
	const onUnsent = mock((_content: UserContent[], _draftKey: string) => {});
	const hook = renderHook(
		({ client }) =>
			useSubagentTarget({
				client,
				draftKey: "chat-v3-draft:t1",
				focusedId: explore.id,
				items: itemsOf(explore),
				onSend: () => {},
				onStop: () => {},
				onUnsent,
			}),
		{ initialProps: { client: old.client } },
	);
	const send = () =>
		act(async () => {
			void hook.result.current.onSend(typed, {
				steer: false,
				draft: textDraft(""),
			});
		});
	return { hook, old, active, onUnsent, send };
}

test("a late unsupported reply from the old client keeps the new client's host block", async () => {
	const { hook, old, active, send } = renderReconnect();
	await send();
	hook.rerender({ client: active.client });
	await send();
	await act(async () => active.settle[0]?.resolve("unsupported"));
	expect(hook.result.current.target?.blockedBy).toBe("host");

	await act(async () => old.settle[0]?.resolve("unsupported"));
	expect(hook.result.current.target?.blockedBy).toBe("host");
});

test("a late failure from the old client returns the text to the main chat when the new host cannot steer", async () => {
	const { hook, old, active, onUnsent, send } = renderReconnect();
	await send();
	hook.rerender({ client: active.client });
	await send();
	await act(async () => active.settle[0]?.resolve("unsupported"));
	onUnsent.mockClear();

	await act(async () => old.settle[0]?.reject(new Error("disconnected")));
	expect(onUnsent).toHaveBeenCalledWith(typed, "chat-v3-draft:t1");
});
