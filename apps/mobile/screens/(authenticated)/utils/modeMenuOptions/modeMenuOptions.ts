import type Ionicons from "@expo/vector-icons/Ionicons";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { HIDDEN_MODE_IDS } from "@superset/chat/core";
import type { ComponentProps } from "react";

type ModeCopy = {
	title: MessageDescriptor;
	description: MessageDescriptor;
	icon: ComponentProps<typeof Ionicons>["name"];
	unrestricted?: true;
};

export type ModeMenuOption = {
	id: string;
	label: string;
	description: string;
	icon: ModeCopy["icon"];
	unrestricted: boolean;
};

const ASK_FOR_APPROVAL: ModeCopy = {
	title: msg({ message: "Ask for approval" }),
	description: msg({ message: "Asks before edits and commands" }),
	icon: "pause",
};
const APPROVE_FOR_ME: ModeCopy = {
	title: msg({ message: "Approve for me" }),
	description: msg({ message: "Asks only for risky actions" }),
	icon: "play",
};
const APPROVE_EDITS: ModeCopy = {
	title: msg({ message: "Approve edits" }),
	description: msg({
		message: "Edit files without asking; ask before commands",
	}),
	icon: "create",
};
const FULL_ACCESS: ModeCopy = {
	title: msg({ message: "Full access" }),
	description: msg({ message: "Rarely asks before acting" }),
	icon: "play-forward",
	unrestricted: true,
};

const KNOWN_MODES: Readonly<Record<string, ModeCopy>> = {
	default: ASK_FOR_APPROVAL,
	ask: ASK_FOR_APPROVAL,
	"read-only": ASK_FOR_APPROVAL,
	acceptEdits: APPROVE_EDITS,
	"accept-edits": APPROVE_EDITS,
	plan: {
		title: msg({ message: "Plan" }),
		description: msg({ message: "Read and plan without changing anything" }),
		icon: "reader",
	},
	auto: APPROVE_FOR_ME,
	agent: APPROVE_FOR_ME,
	bypassPermissions: FULL_ACCESS,
	"full-access": FULL_ACCESS,
	"agent-full-access": FULL_ACCESS,
};

type Mode = { id: string; label: string };
type Translate = (message: MessageDescriptor) => string;

/** One permission mode, named and drawn as desktop does. */
export function modeMenuOption(
	mode: Mode,
	translate: Translate,
): ModeMenuOption {
	const known = KNOWN_MODES[mode.id];
	return known
		? {
				id: mode.id,
				label: translate(known.title),
				description: translate(known.description),
				icon: known.icon,
				unrestricted: known.unrestricted === true,
			}
		: {
				id: mode.id,
				label: mode.label,
				description: "",
				icon: "options",
				unrestricted: false,
			};
}

/** The permission modes a picker offers. */
export function modeMenuOptions(
	modes: readonly Mode[],
	translate: Translate,
): ModeMenuOption[] {
	return modes
		.filter((mode) => !HIDDEN_MODE_IDS.has(mode.id))
		.map((mode) => modeMenuOption(mode, translate));
}
