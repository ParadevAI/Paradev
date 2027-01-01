import type { EvalCase } from "../evalCase/index.ts";
import { agentBackground } from "./agentBackground.ts";
import { agentInTurn } from "./agentInTurn.ts";
import { agentMessageWorking } from "./agentMessageWorking.ts";
import { agentResume } from "./agentResume.ts";
import { agentStop } from "./agentStop.ts";
import { appTool } from "./appTool.ts";
import { bashBackground } from "./bashBackground.ts";
import { bashTimeout } from "./bashTimeout.ts";
import { connectCard } from "./connectCard.ts";
import { helperSkillScript } from "./helperSkillScript.ts";
import { listAgents } from "./listAgents.ts";
import { monitorEvent } from "./monitorEvent.ts";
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
	bashBackground,
	bashTimeout,
	monitorEvent,
	agentBackground,
	agentMessageWorking,
	agentResume,
	agentStop,
	agentInTurn,
	helperSkillScript,
	listAgents,
	rollover,
	stepBudget,
];
