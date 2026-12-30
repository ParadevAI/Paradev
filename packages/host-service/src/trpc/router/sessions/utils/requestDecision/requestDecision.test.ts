import { describe, expect, test } from "bun:test";
import type { ApprovalRequest, FormField } from "@superset/chat/protocol";
import { type RequestAnswer, requestDecision } from "./requestDecision";

const item = (fields: Partial<ApprovalRequest>): ApprovalRequest => ({
	id: "request-1",
	kind: "approval_request",
	targetItemId: null,
	title: "Run a command",
	status: "pending",
	startedAtMs: 1,
	...fields,
});

const permission = item({
	options: [
		{
			optionId: "allow-with-updates",
			label: "Yes, and don't ask again for node commands",
			kind: "allow_always",
		},
		{ optionId: "allow-once", label: "Yes", kind: "allow_once" },
		{ optionId: "reject", label: "No", kind: "reject_once" },
	],
});

const question = (...fields: FormField[]) =>
	item({ form: { message: "Pick", fields } });
const colour: FormField = {
	id: "colour",
	input: "single",
	required: true,
	options: [
		{ value: "r", label: "Red" },
		{ value: "b", label: "Blue" },
	],
};
const colourText: FormField = { id: "colour_custom", input: "text" };
const size: FormField = {
	id: "size",
	input: "multi",
	required: true,
	options: [
		{ value: "s", label: "Small" },
		{ value: "l", label: "Large" },
	],
};

describe("requestDecision", () => {
	test.each<[string, RequestAnswer, string]>([
		["accept", { type: "accept" }, "allow-once"],
		["decline", { type: "decline" }, "reject"],
		["an option id", { type: "option", option: "reject" }, "reject"],
		["an option label", { type: "option", option: "yes" }, "allow-once"],
	])("%s picks the option that means it, not a standing rule", (_name, answer, optionId) => {
		expect(requestDecision(permission, answer)).toEqual({
			type: "option",
			optionId,
		});
	});

	test("an option label that differs only in case from another picks its own", () => {
		const options = [
			{ optionId: "1", label: "us" },
			{ optionId: "2", label: "US" },
		];
		expect(
			requestDecision(item({ options }), { type: "option", option: "US" }),
		).toEqual({ type: "option", optionId: "2" });
	});

	test("an option label that two options share is refused, not guessed", () => {
		const options = [
			{ optionId: "1", label: "Allow", kind: "allow_always" as const },
			{ optionId: "2", label: "Allow", kind: "allow_once" as const },
		];
		expect(() =>
			requestDecision(item({ options }), { type: "option", option: "Allow" }),
		).toThrow(/does not name one option/);
	});

	test("a required field named like an object method is still missed", () => {
		const required: FormField = {
			id: "constructor",
			input: "text",
			required: true,
		};
		const note: FormField = { id: "note", input: "text" };
		expect(() =>
			requestDecision(question(required, note), {
				type: "form",
				values: { note: "Hello" },
			}),
		).toThrow(/still needs an answer for constructor/);
	});

	test("allow for the session never picks a rule that outlasts it", () => {
		expect(() =>
			requestDecision(permission, { type: "accept_for_session" }),
		).toThrow(/no option to allow it for the session only/);
		expect(
			requestDecision(
				item({
					options: [
						{ optionId: "allow_always", label: "Always", kind: "allow_always" },
						{
							optionId: "allow_for_session",
							label: "Yes, for this session",
							kind: "allow_always",
						},
					],
				}),
				{ type: "accept_for_session" },
			),
		).toEqual({ type: "option", optionId: "allow_for_session" });
	});

	test("a request without options takes the bare decision", () => {
		for (const type of ["accept", "accept_for_session", "decline"] as const)
			expect(requestDecision(item({}), { type })).toEqual({ type });
		expect(requestDecision(permission, { type: "cancel" })).toEqual({
			type: "cancel",
		});
	});

	test("one question takes a label, a value or free text", () => {
		const answer = (text: string, ...fields: FormField[]) =>
			requestDecision(question(...fields), { type: "answer", answer: text });
		expect(answer("blue", colour)).toEqual({
			type: "form",
			values: { colour: "b" },
		});
		expect(answer("b", colour)).toEqual({
			type: "form",
			values: { colour: "b" },
		});
		expect(answer("Teal", colour, colourText)).toEqual({
			type: "form",
			values: { colour_custom: "Teal" },
		});
		expect(() => answer("Teal", colour)).toThrow(/choices: "Red", "Blue"/);
	});

	test("several questions are answered by field id, and none may be missed", () => {
		const both = question(colour, size);
		expect(
			requestDecision(both, {
				type: "form",
				values: { colour: "Red", size: ["small", "l"] },
			}),
		).toEqual({ type: "form", values: { colour: "r", size: ["s", "l"] } });
		expect(() =>
			requestDecision(both, { type: "form", values: { colour: "Red" } }),
		).toThrow(/still needs an answer for size/);
		expect(() =>
			requestDecision(both, { type: "answer", answer: "Red" }),
		).toThrow(/asks 2 questions/);
	});

	test("a choice given twice is sent once", () => {
		expect(
			requestDecision(question(size), {
				type: "answer",
				answer: ["Small", "s"],
			}),
		).toEqual({ type: "form", values: { size: ["s"] } });
	});

	test("an approval is not an answer to a question", () => {
		expect(() => requestDecision(question(colour), { type: "accept" })).toThrow(
			/takes an answer, not an approval/,
		);
	});
});
