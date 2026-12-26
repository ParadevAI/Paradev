import type { AnyOperation } from "../../operation";
import { automationsArchive } from "./archive";
import { automationsCreate } from "./create";
import { automationsDelete } from "./delete";
import { automationsGet } from "./get";
import { automationsGetPrompt } from "./get-prompt";
import { automationsList } from "./list";
import { automationsLogs } from "./logs";
import { automationsPause } from "./pause";
import { automationsResume } from "./resume";
import { automationsRun } from "./run";
import { automationsSetPrompt } from "./set-prompt";
import { automationsTriggerOptions } from "./trigger-options";
import { automationsUnarchive } from "./unarchive";
import { automationsUpdate } from "./update";

export const AUTOMATIONS_OPERATIONS: AnyOperation[] = [
	automationsList,
	automationsGet,
	automationsGetPrompt,
	automationsCreate,
	automationsUpdate,
	automationsSetPrompt,
	automationsArchive,
	automationsUnarchive,
	automationsDelete,
	automationsPause,
	automationsResume,
	automationsTriggerOptions,
	automationsRun,
	automationsLogs,
];
