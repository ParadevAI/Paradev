import type { TriggerConfigInput } from "@superset/shared/automation-triggers";

/** Events of these kinds reach only the automations of the person whose account they came to. */
const PERSONAL_KINDS = new Set<string>(["gmail", "linear"]);

const usesMe = (config: TriggerConfigInput) =>
	Object.values(config).some(
		(value) =>
			typeof value === "object" &&
			value !== null &&
			"mode" in value &&
			value.mode === "me",
	);

/** Why a Dev without an owner cannot have a trigger of this kind at all, or null. */
export const needsOwner = (kind: string): string | null =>
	PERSONAL_KINDS.has(kind)
		? `A group's Dev has no accounts of its own, so it cannot use a ${kind} trigger: use a member's Dev`
		: null;

/**
 * Why a Dev without an owner cannot have these triggers, or null: they match on
 * the owner's own account, so they would never fire.
 */
export function needsAccount(configs: TriggerConfigInput[]): string | null {
	for (const { kind } of configs) {
		const reason = needsOwner(kind);
		if (reason) return reason;
	}
	return configs.some(usesMe)
		? 'A group\'s Dev has no accounts of its own, so a trigger cannot name "me"'
		: null;
}
