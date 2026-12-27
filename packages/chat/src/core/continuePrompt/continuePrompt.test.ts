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
	] as const)("keeps %s through a wording change and a protocol round trip", (kind) => {
		const [part] = continuePrompt(kind);
		const changed = userContentSchema.parse({
			...part,
			text: "Pick up the task again.",
		});
		expect(continuationKind([changed])).toBe(kind);
		expect(isContinuePrompt([changed, ...FOLLOW_UP])).toBe(false);
	});

	test("an unknown marker leaves a regular message readable", () => {
		const part = userContentSchema.parse({
			type: "text",
			text: "Hello",
			continuation: "future",
		});
		expect(continuationKind([part])).toBeUndefined();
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
