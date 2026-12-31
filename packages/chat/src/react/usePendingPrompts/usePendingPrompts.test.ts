import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { Outbox } from "../../core";
import type { UserContent } from "../../protocol";
import { registerDom } from "../../testing/registerDom";
import { usePendingPrompts } from "./usePendingPrompts";

registerDom();
const { cleanup, renderHook } = await import("@testing-library/react");

afterEach(cleanup);

test("messages queued during a later reconnect drain once liveness is checked", () => {
	const sendPrompt = mock(
		(_content: UserContent[], _steer: undefined, _clientId: string) => {},
	);
	const onSent = mock(() => {});
	const first: UserContent[][] = [[{ type: "text", text: "first" }]];
	const later: UserContent[][] = [[{ type: "text", text: "after wake" }]];
	const { rerender } = renderHook(
		(props: { held: boolean; ready: boolean; prompts: UserContent[][] }) =>
			usePendingPrompts({ ...props, onSent, sendPrompt }),
		{ initialProps: { held: false, ready: true, prompts: first } },
	);
	expect(sendPrompt.mock.calls.map(([content]) => content)).toEqual([first[0]]);
	rerender({ held: false, ready: true, prompts: [] });
	rerender({ held: true, ready: true, prompts: later });
	expect(sendPrompt).toHaveBeenCalledTimes(1);
	rerender({ held: false, ready: false, prompts: later });
	expect(sendPrompt).toHaveBeenCalledTimes(1);
	rerender({ held: false, ready: true, prompts: later });
	rerender({ held: false, ready: true, prompts: later });
	expect(sendPrompt.mock.calls.map(([content]) => content)).toEqual([
		first[0],
		later[0],
	]);
	expect(onSent).toHaveBeenCalledTimes(2);
});

test("a held prompt is sent with the client id its row had while held", () => {
	const sendPrompt = mock(
		(_content: UserContent[], _steer: undefined, _clientId: string) => {},
	);
	const prompts: UserContent[][] = [[{ type: "text", text: "while waking" }]];
	const { result, rerender } = renderHook(
		(props: { held: boolean }) =>
			usePendingPrompts({
				...props,
				onSent: () => {},
				prompts,
				ready: true,
				sendPrompt,
			}),
		{ initialProps: { held: true } },
	);
	const [heldId] = result.current.clientIds;
	rerender({ held: false });
	expect(sendPrompt.mock.calls[0]?.[2]).toBe(heldId as string);
});

test("a held prompt keeps its id when the store copies it", () => {
	const prompt: UserContent[] = [{ type: "text", text: "while waking" }];
	const { result, rerender } = renderHook(
		(props: { prompts: UserContent[][] }) =>
			usePendingPrompts({
				...props,
				held: true,
				onSent: () => {},
				ready: true,
				sendPrompt: () => {},
			}),
		{ initialProps: { prompts: [prompt] } },
	);
	const [before] = result.current.clientIds;
	rerender({ prompts: [structuredClone(prompt)] });
	expect(result.current.clientIds[0]).toBe(before as string);
});

test("a queue sent and filled again gets new ids", () => {
	const prompt: UserContent[] = [{ type: "text", text: "again" }];
	const { result, rerender } = renderHook(
		(props: { held: boolean; prompts: UserContent[][] }) =>
			usePendingPrompts({
				...props,
				onSent: () => {},
				ready: true,
				sendPrompt: () => {},
			}),
		{ initialProps: { held: true, prompts: [prompt] } },
	);
	const [first] = result.current.clientIds;
	rerender({ held: false, prompts: [prompt] });
	rerender({ held: true, prompts: [] });
	rerender({ held: true, prompts: [structuredClone(prompt)] });
	expect(result.current.clientIds[0]).not.toBe(first as string);
});

test("a held queue emptied for a moment keeps its ids", () => {
	const prompt: UserContent[] = [{ type: "text", text: "moving" }];
	const { result, rerender } = renderHook(
		(props: { prompts: UserContent[][] }) =>
			usePendingPrompts({
				...props,
				held: true,
				onSent: () => {},
				ready: true,
				sendPrompt: () => {},
			}),
		{ initialProps: { prompts: [prompt] } },
	);
	const [before] = result.current.clientIds;
	rerender({ prompts: [] });
	rerender({ prompts: [prompt] });
	expect(result.current.clientIds[0]).toBe(before as string);
});

test("a prompt handed back from a failed send keeps its outbox row's id", () => {
	const sendPrompt = mock(
		(_content: UserContent[], _steer: undefined, _clientId: string) => {},
	);
	const prompt: UserContent[] = [{ type: "text", text: "to a gone chat" }];
	const { result, rerender } = renderHook(
		(props: { held: boolean; prompts: UserContent[][] }) =>
			usePendingPrompts({
				...props,
				onSent: () => {},
				ready: true,
				sendPrompt,
			}),
		{ initialProps: { held: false, prompts: [prompt] } },
	);
	const sentId = sendPrompt.mock.calls[0]?.[2] as string;
	rerender({ held: true, prompts: [] });
	result.current.keepClientId(prompt, sentId);
	rerender({ held: true, prompts: [prompt] });
	expect(result.current.clientIds[0]).toBe(sentId);
	rerender({ held: false, prompts: [prompt] });
	expect(sendPrompt.mock.calls[1]?.[2]).toBe(sentId);
});

test("ids come from the given maker, never from a global that React Native lacks", () => {
	const global = spyOn(crypto, "randomUUID").mockImplementation(() => {
		throw new Error("no crypto.randomUUID here");
	});
	const prompts: UserContent[][] = [[{ type: "text", text: "while pending" }]];
	const { result } = renderHook(() =>
		usePendingPrompts({
			held: true,
			mintId: () => "own-id",
			onSent: () => {},
			prompts,
			ready: false,
			sendPrompt: () => {},
		}),
	);
	expect(result.current.clientIds).toEqual(["own-id"]);
	expect(global).not.toHaveBeenCalled();
	global.mockRestore();
});

/** Drains prompts named by their text through a real outbox; each send waits to be answered. */
function drain(names: string[]) {
	const sent: string[] = [];
	const answers = new Map<string, { accept: () => void; refuse: () => void }>();
	const nameOf = (content: UserContent[]) =>
		content.map((part) => (part.type === "text" ? part.text : "")).join("");
	const outbox = new Outbox({
		send: ({ content }) =>
			new Promise<void>((resolve, reject) => {
				const name = nameOf(content);
				sent.push(name);
				answers.set(name, {
					accept: resolve,
					refuse: () => reject(new Error("refused")),
				});
			}),
	});
	const prompts: UserContent[][] = names.map((text) => [
		{ type: "text", text },
	]);
	renderHook(() =>
		usePendingPrompts({
			held: false,
			onSent: () => {},
			prompts,
			ready: true,
			sendPrompt: (content, steer, clientId) => {
				outbox.enqueue(content, steer, clientId);
				void outbox.flush();
			},
		}),
	);
	const answer = async (name: string, how: "accept" | "refuse") => {
		answers.get(name)?.[how]();
		await new Promise((resolve) => setImmediate(resolve));
	};
	const failed = () =>
		outbox
			.snapshot()
			.filter(({ state }) => state === "failed")
			.map(({ content }) => nameOf(content));
	return { sent, answer, failed };
}

test.each([
	[["one", "two"]],
	[["one", "two", "three"]],
])("prompts %p go in the order typed, each after the one before is accepted", async (names) => {
	const { sent, answer } = drain(names);
	for (const [index, name] of names.entries()) {
		expect(sent).toEqual(names.slice(0, index + 1));
		await answer(name, "accept");
	}
	expect(sent).toEqual(names);
});

test("a refused prompt fails alone; the ones after it still go, in order", async () => {
	const { sent, answer, failed } = drain(["one", "two", "three"]);
	await answer("one", "refuse");
	expect(sent).toEqual(["one", "two"]);
	await answer("two", "accept");
	await answer("three", "accept");
	expect(sent).toEqual(["one", "two", "three"]);
	expect(failed()).toEqual(["one"]);
});
