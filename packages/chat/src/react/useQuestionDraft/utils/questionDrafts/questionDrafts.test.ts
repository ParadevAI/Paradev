import { expect, test } from "bun:test";
import {
	forgetQuestionDrafts,
	questionDraft,
	saveQuestionDraft,
} from "./questionDrafts";

const draft = { values: { color: "red" }, pageIndex: 1 };

test("keeps drafts for the 20 most recent sessions only", () => {
	for (let index = 0; index < 21; index++) {
		saveQuestionDraft(`bounded-${index}`, "question", draft);
	}
	expect(questionDraft("bounded-0", "question")).toBeUndefined();
	expect(questionDraft("bounded-20", "question")).toEqual(draft);
	for (let index = 0; index < 21; index++) {
		forgetQuestionDrafts(`bounded-${index}`);
	}
});

test("forgetting a session drops only its drafts", () => {
	saveQuestionDraft("forget-closed", "question", draft);
	saveQuestionDraft("forget-kept", "question", draft);
	forgetQuestionDrafts("forget-closed");
	expect(questionDraft("forget-closed", "question")).toBeUndefined();
	expect(questionDraft("forget-kept", "question")).toEqual(draft);
	forgetQuestionDrafts("forget-kept");
});
