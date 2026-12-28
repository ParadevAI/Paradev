import { describe, expect, test } from "bun:test";
import { EVAL_CASES } from "./cases/index.ts";
import { checkEval } from "./checkEval/index.ts";
import { runEval } from "./runEval/index.ts";
import { scriptedModel } from "./scriptedModel/index.ts";

describe("Dev evals, scripted model", () => {
	for (const evalCase of EVAL_CASES) {
		const run = evalCase.failing ? test.failing : test;
		run(evalCase.name, async () => {
			const model = await scriptedModel();
			try {
				const result = await runEval(evalCase, { model });
				expect(checkEval(evalCase, result)).toEqual([]);
			} finally {
				model.close();
			}
		});
	}
});
