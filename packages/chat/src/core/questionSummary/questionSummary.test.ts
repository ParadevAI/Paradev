import { describe, expect, it } from "bun:test";
import type { ApprovalRequest, FormField } from "../../protocol";
import { questionSummary } from "./questionSummary";

const database: FormField = {
	id: "database",
	input: "single",
	title: "Database",
	options: [
		{ value: "neon", label: "Neon branch" },
		{ value: "local", label: "Local Postgres" },
	],
};
const databaseOther: FormField = { id: "database_custom", input: "text" };
const checks: FormField = {
	id: "checks",
	input: "multi",
	description: "Which checks run first?",
	options: [
		{ value: "types", label: "Typecheck" },
		{ value: "tests", label: "Tests" },
	],
};
const force: FormField = { id: "force", input: "boolean" };

function summary(
	fields: FormField[],
	decision: ApprovalRequest["decision"],
	status: ApprovalRequest["status"] = "answered",
) {
	return questionSummary(
		{ decision, status },
		{ message: "Before I start", fields },
		{ yes: "Yes", no: "No" },
	);
}

describe("questionSummary", () => {
	it("names each answered question and the labels of its choices", () => {
		expect(
			summary([database, databaseOther, checks, force], {
				type: "form",
				values: {
					database: "neon",
					checks: ["types", "tests"],
					force: "false",
				},
			}),
		).toEqual({
			asked: 3,
			answers: [
				{ id: "database", question: "Database", answer: "Neon branch" },
				{
					id: "checks",
					question: "Which checks run first?",
					answer: "Typecheck, Tests",
				},
				{ id: "force", question: "Before I start", answer: "No" },
			],
		});
	});

	it("adds the typed answer to the choice, or shows it alone", () => {
		const answer = (values: Record<string, string>) =>
			summary([database, databaseOther], { type: "form", values }).answers[0]
				?.answer;
		expect(answer({ database: "neon", database_custom: " EU only " })).toBe(
			"Neon branch, EU only",
		);
		expect(answer({ database_custom: "SQLite" })).toBe("SQLite");
	});

	it("gives the outcome when no answer shows it", () => {
		expect(summary([database], { type: "decline" })).toEqual({
			asked: 1,
			answers: [],
			outcome: { kind: "skipped" },
		});
		expect(summary([database], { type: "form", values: {} }).outcome).toEqual({
			kind: "answered",
		});
		expect(summary([database], undefined, "stale").outcome).toEqual({
			kind: "expired",
		});
	});
});
