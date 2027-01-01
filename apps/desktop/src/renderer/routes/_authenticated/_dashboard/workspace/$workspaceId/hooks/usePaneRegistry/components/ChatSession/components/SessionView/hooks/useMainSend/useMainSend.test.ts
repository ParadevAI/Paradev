import { afterEach, expect, mock, test } from "bun:test";
import type {
	ApprovalRequest,
	Decision,
	UserContent,
} from "@superset/chat/protocol";
import { cleanup, renderHook } from "@testing-library/react";
import { useMainSend } from "./useMainSend";

afterEach(cleanup);

function approval(id: string, parentItemId?: string): ApprovalRequest {
	return {
		id,
		kind: "approval_request",
		targetItemId: null,
		title: id,
		status: "pending",
		startedAtMs: 1,
		...(parentItemId ? { parentItemId } : {}),
	};
}

test("a send cancels a question it cannot answer and steers, leaving async questions and subagents alone", () => {
	const respondToApproval = mock(
		async (_approvalId: string, _decision: Decision) => {},
	);
	const sendPrompt = mock(
		(_content: UserContent[], _options: unknown, _draft: unknown) => {},
	);
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [
				{
					...approval("question:main"),
					form: {
						message: "Which color?",
						fields: [
							{
								id: "color",
								input: "single",
								options: [{ value: "blue", label: "Blue" }],
							},
						],
					},
				},
				{
					...approval("question:async"),
					form: { message: "Which color?", fields: [], nonBlocking: true },
				},
				approval("approval:sub", "subagent:c1"),
			],
			holdPrompt: undefined,
			loaded: true,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId: "t1",
			sendPrompt,
			softSteer: true,
		}),
	);

	result.current([{ type: "text", text: "why are you stuck?" }], {
		steer: false,
		draft: { segments: [], attachments: [] },
	});

	expect(respondToApproval.mock.calls).toEqual([
		["question:main", { type: "cancel" }],
	]);
	expect(sendPrompt).toHaveBeenCalledTimes(1);
	expect(sendPrompt.mock.calls[0]?.[1]).toEqual({ expectedTurnId: "t1" });
});

const toolApproval = (id: string, parentItemId?: string): ApprovalRequest => ({
	...approval(id, parentItemId),
	runsTool: true,
});

function sentWith(
	softSteer: boolean,
	steer: boolean,
	approvals: ApprovalRequest[] = [],
) {
	const respondToApproval = mock(async () => {});
	const sendPrompt = mock(
		(_content: UserContent[], _options: unknown, _draft: unknown) => {},
	);
	const { result } = renderHook(() =>
		useMainSend({
			approvals,
			holdPrompt: undefined,
			loaded: true,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId: "t1",
			sendPrompt,
			softSteer,
		}),
	);
	result.current([{ type: "text", text: "hi" }], {
		steer,
		draft: { segments: [], attachments: [] },
	});
	expect(sendPrompt).toHaveBeenCalledTimes(1);
	expect(respondToApproval).not.toHaveBeenCalled();
	return sendPrompt.mock.calls[0]?.[1];
}

test("a steer is soft when steering is the default, and hard when asked for by hand", () => {
	expect(sentWith(true, true)).toEqual({ expectedTurnId: "t1", soft: true });
	expect(sentWith(true, false)).toBeUndefined();
	expect(sentWith(false, true)).toEqual({ expectedTurnId: "t1" });
	expect(sentWith(false, false)).toBeUndefined();
});

test("a send queues and keeps a tool approval open, for both settings and ⌘↵", () => {
	for (const softSteer of [true, false]) {
		for (const steer of [true, false]) {
			expect(
				sentWith(softSteer, steer, [toolApproval("approval:main")]),
			).toBeUndefined();
		}
	}
});

test("a plan approval beside a tool approval stays open too", () => {
	expect(
		sentWith(true, true, [approval("plan"), toolApproval("approval:main")]),
	).toBeUndefined();
});

test.each([
	[
		"a plan, or any approval from a host without the field",
		approval("approval:main"),
		"t1",
		{ expectedTurnId: "t1" },
	],
	[
		"a tool with no running turn",
		toolApproval("approval:main"),
		null,
		undefined,
	],
] as const)("a message on the approval of %s cancels it and sends", (_name, request, runningTurnId, options) => {
	const respondToApproval = mock(async (_id: string, _answer: Decision) => {});
	const sendPrompt = mock(
		(_content: UserContent[], _options: unknown, _draft: unknown) => {},
	);
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [request],
			holdPrompt: undefined,
			loaded: true,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId,
			sendPrompt,
			softSteer: false,
		}),
	);
	result.current([{ type: "text", text: "skip step 2" }], {
		steer: false,
		draft: { segments: [], attachments: [] },
	});
	expect(respondToApproval.mock.calls).toEqual([
		["approval:main", { type: "cancel" }],
	]);
	expect(sendPrompt).toHaveBeenCalledTimes(1);
	expect(sendPrompt.mock.calls[0]?.[1]).toEqual(options);
});

test("a subagent's tool approval does not stop a steer", () => {
	expect(
		sentWith(true, true, [toolApproval("approval:sub", "subagent:c1")]),
	).toEqual({ expectedTurnId: "t1", soft: true });
});

test("a new prompt queues normally while Codex has an async question open", () => {
	expect(
		sentWith(false, false, [
			{
				...approval("q1"),
				form: {
					message: "Which color?",
					fields: [
						{
							id: "color",
							input: "single",
							options: [
								{ value: "blue", label: "Blue" },
								{ value: "red", label: "Red" },
							],
						},
					],
					nonBlocking: true,
				},
			},
		]),
	).toBeUndefined();
});

test("a typed reply answers the only async text question without sending a second prompt", () => {
	const respondToApproval = mock(async (_id: string, _answer: Decision) => {});
	const sendPrompt = mock(() => {});
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [
				{
					...approval("q1"),
					form: {
						message: "Project name?",
						fields: [{ id: "name", input: "text" }],
						nonBlocking: true,
					},
				},
			],
			loaded: true,
			holdPrompt: undefined,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId: "t1",
			sendPrompt,
			softSteer: true,
		}),
	);
	result.current([{ type: "text", text: "Orchid" }], {
		steer: true,
		draft: { segments: [], attachments: [] },
	});
	expect(respondToApproval.mock.calls).toEqual([
		["q1", { type: "form", values: { name: "Orchid" } }],
	]);
	expect(sendPrompt).not.toHaveBeenCalled();
});
