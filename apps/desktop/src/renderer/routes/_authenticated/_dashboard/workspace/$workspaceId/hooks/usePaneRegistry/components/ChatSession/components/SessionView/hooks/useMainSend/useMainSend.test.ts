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

test("sending cancels the main agent's approvals and leaves subagents' alone", () => {
	const respondToApproval = mock(
		async (_approvalId: string, _decision: Decision) => {},
	);
	const sendPrompt = mock((_content: UserContent[]) => {});
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [
				approval("approval:main"),
				{
					...approval("question"),
					form: { message: "Which color?", fields: [], nonBlocking: true },
				},
				approval("approval:sub", "subagent:c1"),
			],
			holdPrompt: undefined,
			loaded: true,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId: null,
			sendPrompt,
			softSteer: false,
		}),
	);

	result.current([{ type: "text", text: "why are you stuck?" }], {
		steer: false,
		draft: { segments: [], attachments: [] },
	});

	expect(respondToApproval.mock.calls).toEqual([
		["approval:main", { type: "cancel" }],
	]);
	expect(sendPrompt).toHaveBeenCalledTimes(1);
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

test("a prompt with its own mode waits for the turn and answers no approval", () => {
	const respondToApproval = mock(async () => {});
	const sendPrompt = mock(() => {});
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [approval("approval:main")],
			holdPrompt: undefined,
			loaded: true,
			onAnswerFailed: () => {},
			respondToApproval,
			runningTurnId: "t1",
			sendPrompt,
			softSteer: true,
		}),
	);
	const content: UserContent[] = [{ type: "text", text: "fix the auth bug" }];
	const draft = { segments: [], attachments: [] };
	result.current(content, {
		steer: true,
		draft,
		startWith: { modeId: "plan" },
	});
	expect(sendPrompt.mock.calls as unknown[]).toEqual([
		[content, undefined, draft, { modeId: "plan" }],
	]);
	expect(respondToApproval).not.toHaveBeenCalled();
});

test("a prompt with its own mode goes back to the composer while prompts are held", () => {
	const holdPrompt = mock((_content: UserContent[]) => {});
	const onAnswerFailed = mock((_draft: unknown) => {});
	const sendPrompt = mock(() => {});
	const { result } = renderHook(() =>
		useMainSend({
			approvals: [],
			holdPrompt,
			loaded: true,
			onAnswerFailed,
			respondToApproval: async () => {},
			runningTurnId: null,
			sendPrompt,
			softSteer: true,
		}),
	);
	const content: UserContent[] = [{ type: "text", text: "fix the auth bug" }];
	const draft = {
		segments: [{ type: "text" as const, text: "/plan fix the auth bug" }],
		attachments: [],
	};
	result.current(content, { steer: false, draft });
	result.current(content, {
		steer: false,
		draft,
		startWith: { modeId: "plan" },
	});
	expect(holdPrompt.mock.calls).toEqual([[content]]);
	expect(onAnswerFailed.mock.calls).toEqual([[draft]]);
	expect(sendPrompt).not.toHaveBeenCalled();
});
