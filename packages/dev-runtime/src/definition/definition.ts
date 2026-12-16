import { describeDev } from "@superset/chats-core";
import {
	DEFAULT_MODEL,
	DEFAULT_TIERS,
	type RouterTiers,
} from "../model/defaults/index.ts";
import type { DevIdentity } from "../prompt/orientation/index.ts";
import type { SkillEntry } from "../skills/skillIndex/index.ts";

export type DevKind = "personal" | "group" | "custom" | "added";

/** An app the Dev may use in a turn, as `turnApps()` gives it. */
export interface TurnApp {
	name: string;
	displayName: string;
	description: string;
	/** Where the app's tools are served, under the API's routes for boxes. */
	path: string;
	accounts: string[];
}

/** What the prompt is built from, apart from the Dev's files, which a reader gives. */
export interface PromptInputs {
	identity: DevIdentity | null;
	agentDir: string;
	chatId: string;
	ownerOneToOne: boolean;
	devAsk: boolean;
}

export interface DevDefinition {
	devId: string;
	/** `id` is a gateway model, or `auto` to pick a tier per turn; each tier's first model answers, the rest are its fallbacks. */
	model: { id: string; tiers: RouterTiers };
	instructions: PromptInputs;
	apps: TurnApp[];
	skills: SkillEntry[];
	limits: { stepBudgetMs: number; dailyTokens: number };
	/** What happens before an app tool marked `destructiveHint` runs. */
	approvals: { destructiveHint: "allow" | "ask-owner" };
	boxEnv: { HOME: string; PATH: string };
}

export interface DevDefinitionInput {
	devId: string;
	chatId: string;
	dev: { kind: DevKind; name: string; description: string };
	/** The group a group's or added Dev serves; null when it is gone. */
	groupName: string | null;
	/** A personal or custom Dev's owner, by display name; null when there is none. */
	ownerName: string | null;
	ownerOneToOne: boolean;
	devAsk: boolean;
	apps: TurnApp[];
	/** The turn's skill index, from buildSkillIndex. */
	skills: SkillEntry[];
	dailyTokens: number;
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

/** One turn's definition of the Dev. A group's or added Dev has no apps and no plugin skills. */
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
		approvals: { destructiveHint: "allow" },
		boxEnv: BOX_ENV,
	};
}
