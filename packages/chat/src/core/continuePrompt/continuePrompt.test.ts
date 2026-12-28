import { describe, expect, test } from "bun:test";
import { type UserContent, userContentSchema } from "../../protocol/items";
import {
	CONTINUE_AFTER_UPDATE_PROMPT,
	CONTINUE_PROMPT,
	continuationKind,
	continuePrompt,
	isContinuePrompt,
	withoutWaitingContinues,
} from "./continuePrompt";

const text = (value: string): UserContent[] => [{ type: "text", text: value }];
const PROCEED = text(CONTINUE_PROMPT);
const FOLLOW_UP = text("then run the tests");

describe("isContinuePrompt", () => {
	test.each([
		"resume",
		"after_update",
	] as const)("recognizes %s after a protocol round trip and a text-only replay", (kind) => {
		const content = continuePrompt(kind).map((part) =>
			userContentSchema.parse(part),
		);
		const [part] = content;
		if (part?.type !== "text") throw new Error("Expected a text prompt");
		expect(continuationKind({ content, clientId: "generated" })).toBe(kind);
		expect(continuationKind({ content: text(part.text) })).toBe(kind);
		expect(
			continuationKind({ content: text(part.text), clientId: "typed" }),
		).toBeUndefined();
		expect(continuationKind({ content, from: "parent" })).toBeUndefined();
		expect(isContinuePrompt([...content, ...FOLLOW_UP])).toBe(false);
	});

	test("a label cannot turn other queued work into a resume", () => {
		const content: UserContent[] = [
			{ type: "text", text: "Run the tests", continuation: "resume" },
		];
		const work = { interrupted: false, prompts: [content], pausedPrompts: [] };
		expect(withoutWaitingContinues(work)).toBe(work);
		expect(continuationKind({ content, clientId: "sent" })).toBeUndefined();
		expect(
			isContinuePrompt([
				{ type: "text", text: CONTINUE_PROMPT, continuation: "after_update" },
			]),
		).toBe(false);
	});

	test("an unknown marker leaves a regular message readable", () => {
		const part = userContentSchema.parse({
			type: "text",
			text: "Hello",
			continuation: "future",
		});
		expect(continuationKind({ content: [part] })).toBeUndefined();
	});

	test("matches both wordings and nothing a person added to", () => {
		expect(isContinuePrompt(PROCEED)).toBe(true);
		expect(isContinuePrompt(text(CONTINUE_AFTER_UPDATE_PROMPT))).toBe(true);
		expect(isContinuePrompt(text(`Fix the bug. ${CONTINUE_PROMPT}`))).toBe(
			false,
		);
		expect(isContinuePrompt([...PROCEED, ...FOLLOW_UP])).toBe(false);
	});
});

describe("withoutWaitingContinues", () => {
	test("a waiting continue becomes an interruption and the rest keeps its order", () => {
		expect(
			withoutWaitingContinues({
				interrupted: false,
				prompts: [FOLLOW_UP, PROCEED, continuePrompt("after_update")],
				pausedPrompts: [PROCEED, text("and the docs")],
			}),
		).toEqual({
			interrupted: true,
			prompts: [FOLLOW_UP],
			pausedPrompts: [text("and the docs")],
		});
	});

	test("work with no continue waiting is left as it is", () => {
		const work = {
			interrupted: false,
			prompts: [FOLLOW_UP],
			pausedPrompts: [],
		};
		expect(withoutWaitingContinues(work)).toBe(work);
	});
});
