import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { ComposerModeOption } from "@superset/composer";

interface ModeCopy {
	title: MessageDescriptor;
	symbol: string;
}

const ASK_FOR_APPROVAL: ModeCopy = {
	title: msg({ message: "Ask for approval" }),
	symbol: "pause.fill",
};

const APPROVE_FOR_ME: ModeCopy = {
	title: msg({ message: "Approve for me" }),
	symbol: "play.fill",
};

const FULL_ACCESS: ModeCopy = {
	title: msg({ message: "Full access" }),
	symbol: "forward.fill",
};

const KNOWN_MODES: Readonly<Record<string, ModeCopy>> = {
	default: ASK_FOR_APPROVAL,
	"read-only": ASK_FOR_APPROVAL,
	auto: APPROVE_FOR_ME,
	agent: APPROVE_FOR_ME,
	bypassPermissions: FULL_ACCESS,
	"full-access": FULL_ACCESS,
	"agent-full-access": FULL_ACCESS,
};

const HIDDEN_MODE_IDS = new Set(["plan", "acceptEdits", "workspace-write"]);
const UNKNOWN_MODE_SYMBOL = "slider.horizontal.3";

export function composerModeOptions(
	modes: readonly { id: string; label: string }[],
	translate: (descriptor: MessageDescriptor) => string,
): ComposerModeOption[] {
	const offered = modes.filter((mode) => !HIDDEN_MODE_IDS.has(mode.id));
	if (offered.length < 2) return [];
	return offered.map((mode) => {
		const known = KNOWN_MODES[mode.id];
		return known
			? { id: mode.id, label: translate(known.title), symbol: known.symbol }
			: { id: mode.id, label: mode.label, symbol: UNKNOWN_MODE_SYMBOL };
	});
}
