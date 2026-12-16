import { describeDev } from "@superset/chats-core";
import {
	type Approvals,
	DEFAULT_APPROVALS,
} from "../approvals/needsApproval/index.ts";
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
}

export interface PromptInputs {
	identity: DevIdentity | null;
	agentDir: string;
	chatId: string;
	ownerOneToOne: boolean;
	devAsk: boolean;
}

export interface DevDefinition {
	devId: string;
	/** `id` is a gateway model, or `auto` to pick a tier per turn. A tier's first model answers; the others are fallbacks. */
	model: { id: string; tiers: RouterTiers };
	instructions: PromptInputs;
	apps: TurnApp[];
	skills: SkillEntry[];
	limits: { stepBudgetMs: number; dailyTokens: number };
	approvals: Approvals;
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
	apps: TurnApp[];
	/** The turn's skill index, from buildSkillIndex. */
	skills: SkillEntry[];
	dailyTokens: number;
	/** The owner's approval settings; the default when the owner has none. */
	approvals?: Approvals;
}

export const AGENT_DIR = "/agent";
export const STEP_BUDGET_MS = 600_000;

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
		},
		apps: noApps ? [] : input.apps,
		skills: noApps
			? input.skills.filter((skill) => skill.source !== "plugin")
			: input.skills,
		limits: { stepBudgetMs: STEP_BUDGET_MS, dailyTokens: input.dailyTokens },
		approvals: input.approvals ?? DEFAULT_APPROVALS,
		boxEnv: BOX_ENV,
	};
}
