import { draftTriggerSchema } from "@superset/shared/automation-triggers";
import { z } from "zod";

const PROMPT_MAX = 20_000;

export const nameInput = z.string().trim().min(1).max(200);
export const promptInput = z.string().trim().min(1).max(PROMPT_MAX);
export const triggersInput = z.array(draftTriggerSchema).min(1).max(25);
