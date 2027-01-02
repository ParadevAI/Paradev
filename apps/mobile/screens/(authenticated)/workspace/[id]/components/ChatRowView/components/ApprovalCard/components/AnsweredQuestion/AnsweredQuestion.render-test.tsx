import { afterAll, afterEach, expect, test } from "bun:test";
import type { TextProps } from "react-native";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/components/ui/icon": { Icon: () => null },
	"@/components/ui/text": {
		Text: ({ children, numberOfLines }: TextProps) => (
			<span data-line-limit={numberOfLines}>{children}</span>
		),
	},
});
const { cleanup, render } = await import("@testing-library/react");
const { AnsweredQuestion } = await import("./AnsweredQuestion");
const { LONG_QUESTION, ONE_QUESTION, TWO_QUESTIONS, answered } = await import(
	"./fixtures"
);

afterEach(cleanup);

const text = () => document.body.textContent ?? "";

test("one question shows the chosen answer in place of Answered", () => {
	render(
		<AnsweredQuestion
			approval={answered(ONE_QUESTION, { database: "neon" })}
			form={ONE_QUESTION}
		/>,
	);
	expect(text()).toBe(
		"Which database should the preview use?DatabaseNeon branch",
	);
});

test("a long question has no line limit", () => {
	const view = render(
		<AnsweredQuestion
			approval={answered(LONG_QUESTION, { database: "neon" })}
			form={LONG_QUESTION}
		/>,
	);
	const question = view.getByText(LONG_QUESTION.message);
	expect(question.dataset.lineLimit).toBeUndefined();
});

test("several questions show the count and every answer, typed ones too", () => {
	render(
		<AnsweredQuestion
			approval={answered(TWO_QUESTIONS, {
				database_custom: "SQLite",
				checks: ["types", "tests"],
			})}
			form={TWO_QUESTIONS}
		/>,
	);
	expect(text()).toBe("Asked 2 questionsDatabaseSQLiteChecksTypecheck, Tests");
});

test("a skipped question says so", () => {
	render(
		<AnsweredQuestion
			approval={{
				...answered(ONE_QUESTION, {}),
				decision: { type: "decline" },
			}}
			form={ONE_QUESTION}
		/>,
	);
	expect(text()).toBe("Which database should the preview use?Skipped");
});
