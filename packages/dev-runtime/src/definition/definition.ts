import { describeDev } from "@superset/chats-core";
import {
	DEFAULT_MODEL,
	DEFAULT_TIERS,
	type RouterTiers,
} from "../model/defaults/index.ts";
import type { DevIdentity } from "../prompt/orientation/index.ts";
import type { SkillEntry } from "../skills/skillIndex/index.ts";

export type DevKind = "personal" | "group" | "custom" | "added";

/** The same shape as the API's `turnApps()` result. */
export interface TurnApp {
	name: string;
	displayName: string;
	description: string;
	path: string;
	accounts: string[];
	/** The owner's plugin this app serves; absent for Paradev itself. */
	plugin?: string;
}

export interface PromptInputs {
	identity: DevIdentity | null;
	agentDir: string;
	chatId: string;
	ownerOneToOne: boolean;
	devAsk: boolean;
	/** A trigger's own session: it reads the owner's instructions but never changes them. */
	background?: boolean;
}

export interface DevDefinition {
	devId: string;
	/** `id` is a gateway model, or `auto` to pick a tier per turn. A tier's first model answers; the others are fallbacks. */
	model: { id: string; tiers: RouterTiers };
	instructions: PromptInputs;
	apps: TurnApp[];
	skills: SkillEntry[];
	limits: { stepBudgetMs: number; dailyTokens: number };
	boxEnv: { HOME: string; PATH: string };
}

export interface DevDefinitionInput {
	devId: string;
	chatId: string;
	dev: { kind: DevKind; name: string; description: string };
	groupName: string | null;
	ownerName: string | null;
	ownerOneToOne: boolean;
	devAsk: boolean;
	background?: boolean;
	apps: TurnApp[];
	/** The turn's skill index, from buildSkillIndex. */
	skills: SkillEntry[];
	dailyTokens: number;
}

export const AGENT_DIR = "/agent";
/**
 * A step runs in a function stopped at 800 s. No model request starts after the budget; one that started before it
 * gets the room, then the step stops it. Budget and room end at 690 s, which leaves time for the work before the step
 * starts (box wake, reads) and the writes after it ends.
 */
export const STEP_BUDGET_MS = 450_000;
export const MODEL_REQUEST_ROOM_MS = 240_000;

/** The box image's user and the base image's PATH. */
export const BOX_ENV = {
	HOME: "/home/dev",
	PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
};

const hasNoApps = (kind: DevKind) => kind === "group" || kind === "added";

function identityOf(input: DevDefinitionInput): DevIdentity | null {
	const { dev } = input;
	const described = (text: string) => (text ? { description: text } : {});
	if (dev.kind === "group" || dev.kind === "added") {
		if (input.groupName === null) return null;
		return {
			kind: dev.kind,
			name: dev.name,
			groupName: input.groupName,
			...described(dev.description),
		};
	}
	if (input.ownerName === null) return null;
	return {
		kind: dev.kind,
		name: dev.name,
		ownerName: input.ownerName,
		...described(
			describeDev(dev, dev.description, {
				isOwner: false,
				ownerName: input.ownerName,
			}),
		),
	};
}

/** A group's or added Dev has no apps and no plugin skills. */
export function buildDevDefinition(input: DevDefinitionInput): DevDefinition {
	const noApps = hasNoApps(input.dev.kind);
	return {
		devId: input.devId,
		model: {
			id: DEFAULT_MODEL,
			tiers: {
				fast: [...DEFAULT_TIERS.fast],
				medium: [...DEFAULT_TIERS.medium],
				strong: [...DEFAULT_TIERS.strong],
			},
		},
		instructions: {
			identity: identityOf(input),
			agentDir: AGENT_DIR,
			chatId: input.chatId,
			ownerOneToOne: input.ownerOneToOne,
			devAsk: input.devAsk,
			...(input.background ? { background: true } : {}),
		},
		apps: noApps ? [] : input.apps,
		skills: noApps
			? input.skills.filter((skill) => skill.source !== "plugin")
			: input.skills,
		limits: { stepBudgetMs: STEP_BUDGET_MS, dailyTokens: input.dailyTokens },
		boxEnv: BOX_ENV,
	};
}
