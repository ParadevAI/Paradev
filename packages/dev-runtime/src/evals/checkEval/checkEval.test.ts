import { expect, test } from "bun:test";
import type { EvalCase } from "../evalCase/index.ts";
import type { EvalTurnRun } from "../runEval/index.ts";
import { checkEval } from "./checkEval.ts";

const evalCase = (expect: EvalCase["turns"][number]["expect"]): EvalCase => ({
	name: "case",
	dev: { name: "Juniper", ownerName: "Alice", files: {} },
	turns: [{ says: "Hi", model: [], expect }],
});

const turnRun = (more: Partial<EvalTurnRun> = {}): EvalTurnRun => ({
	steps: ["done"],
	state: "done",
	input: "Alice: Hi",
	prompt: "You are Juniper.",
	calls: [
		{ tool: "bash", args: {}, result: { isError: false, text: "3" } },
		{ tool: "reply", args: {}, result: { isError: false, text: "ok" } },
	],
	chat: { replies: ["3 things"], updates: [], questions: [], connectCards: [] },
	box: [],
	started: [],
	helperSaw: [],
	files: {},
	rollover: null,
	handover: null,
	problems: [],
	...more,
});

test("a run that does what its case expects has no failures", () => {
	const run = { name: "case", turns: [turnRun()] };
	expect(
		checkEval(
			evalCase({
				state: "done",
				tools: ["bash", "reply"],
				toolResults: [{ tool: "bash", includes: "3" }],
				replies: ["3 things"],
				boxUsed: false,
			}),
			run,
		),
	).toEqual([]);
});

test("each difference and each runner problem is one failure line for its turn", () => {
	const run = {
		name: "case",
		turns: [turnRun({ problems: ["1 scripted answer(s) were not used"] })],
	};
	expect(
		checkEval(
			evalCase({
				state: "asked",
				tools: ["reply", "bash"],
				replies: ["4 things"],
				files: { "notes.md": ["x"] },
			}),
			run,
		),
	).toEqual([
		"turn 1: 1 scripted answer(s) were not used",
		'turn 1: state: wanted "asked", got "done"',
		'turn 1: tools in order: wanted ["reply","bash"], got ["bash","reply"]',
		'turn 1: file notes.md: wanted ["x"], got "no such file"',
		'turn 1: replies: wanted ["4 things"], got ["3 things"]',
	]);
});
