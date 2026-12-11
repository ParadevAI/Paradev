import { afterEach, expect, mock, test } from "bun:test";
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
	const [first] = result.current.clientIds;
	rerender({ prompts: [] });
	rerender({ prompts: [prompt] });
	expect(result.current.clientIds[0]).not.toBe(first as string);
});
