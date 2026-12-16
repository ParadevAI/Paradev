import { describeDev } from "@superset/chats-core";
import {
	DEFAULT_MODEL,
	DEFAULT_TIERS,
	type RouterTiers,
} from "../model/defaults/index.ts";
import type { DevIdentity } from "../prompt/orientation/index.ts";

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

export interface SkillEntry {
	name: string;
	description: string;
	/** The plugin's or listing's released version; null for the platform's own. */
	version: string | null;
	source: "platform" | "plugin" | "dev";
	/** The plugin the skill comes from, when `source` is "plugin". */
	plugin?: string;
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
	/** The owner's plugins the Dev may use, with the skills of the released version. */
	plugins: {
		name: string;
		version: string;
		skills: readonly { name: string; description: string }[];
	}[];
	/** The registry listing the Dev was made from: its version and its files by path. */
	listing: { version: string; files: Record<string, string> } | null;
	dailyTokens: number;
}

export const AGENT_DIR = "/agent";
export const STEP_BUDGET_MS = 600_000;

/** The box image's user and the base image's PATH. */
export const BOX_ENV = {
	HOME: "/home/dev",
	PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
};

/** The skill every box is given; the box runner writes its text. */
export const PLATFORM_SKILLS: SkillEntry[] = [
	{
		name: "dev-sketches",
		description:
			"How to draw Dev sketches (charts, comparisons, plans, diagrams, tools) that read at a glance in the chat and feel native on iPhone, iPad and the Mac. Read it before you sketch, or write or change a saved sketch.",
		version: null,
		source: "platform",
	},
];

const hasNoApps = (kind: DevKind) => kind === "group" || kind === "added";

/** The `name` and `description` lines of a SKILL.md's front matter; null without both. */
export function skillFrontMatter(
	text: string,
): { name: string; description: string } | null {
	const block = /^---\n([\s\S]*?)\n---/.exec(text)?.[1];
	if (!block) return null;
	const field = (key: string) =>
		new RegExp(`^${key}:\\s*(.+)$`, "m").exec(block)?.[1]?.trim();
	const name = field("name");
	const description = field("description");
	return name && description ? { name, description } : null;
}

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

function listingSkills(listing: DevDefinitionInput["listing"]): SkillEntry[] {
	if (!listing) return [];
	return Object.entries(listing.files).flatMap(([path, text]) => {
		if (!/^skills\/[^/]+\/SKILL\.md$/.test(path)) return [];
		const skill = skillFrontMatter(text);
		return skill
			? [{ ...skill, version: listing.version, source: "dev" as const }]
			: [];
	});
}

/** One turn's definition of the Dev. A group's or added Dev has no apps and no plugin skills. */
export function buildDevDefinition(input: DevDefinitionInput): DevDefinition {
	const noApps = hasNoApps(input.dev.kind);
	const pluginSkills: SkillEntry[] = noApps
		? []
		: input.plugins.flatMap((plugin) =>
				plugin.skills.map((skill) => ({
					name: skill.name,
					description: skill.description,
					version: plugin.version,
					source: "plugin" as const,
					plugin: plugin.name,
				})),
			);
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
		skills: [
			...PLATFORM_SKILLS,
			...pluginSkills,
			...listingSkills(input.listing),
		],
		limits: { stepBudgetMs: STEP_BUDGET_MS, dailyTokens: input.dailyTokens },
		approvals: { destructiveHint: "allow" },
		boxEnv: BOX_ENV,
	};
}
