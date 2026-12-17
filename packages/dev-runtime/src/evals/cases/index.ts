import type { EvalCase } from "../evalCase/index.ts";
import { appTool } from "./appTool.ts";
import { backgroundJob } from "./backgroundJob.ts";
import { connectCard } from "./connectCard.ts";
import { question } from "./question.ts";
import { replyOnly } from "./replyOnly.ts";
import { rollover } from "./rollover.ts";
import { shellOutput } from "./shellOutput.ts";
import { skillScript } from "./skillScript.ts";
import { stepBudget } from "./stepBudget.ts";

export const EVAL_CASES: EvalCase[] = [
	replyOnly,
	shellOutput,
	skillScript,
	appTool,
	connectCard,
	question,
	backgroundJob,
	rollover,
	stepBudget,
];
