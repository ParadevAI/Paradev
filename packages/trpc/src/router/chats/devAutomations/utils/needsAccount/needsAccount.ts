import type { TriggerConfigInput } from "@superset/shared/automation-triggers";

/** Events of these kinds reach only the automations of the person whose account they came to. */
const PERSONAL_KINDS = new Set<TriggerConfigInput["kind"]>(["gmail", "linear"]);

const usesMe = (config: TriggerConfigInput) =>
	Object.values(config).some(
		(value) =>
			typeof value === "object" &&
			value !== null &&
			"mode" in value &&
			value.mode === "me",
	);

/**
 * Why a Dev without an owner cannot have these triggers, or null: they match on
 * the owner's own account, so they would never fire.
 */
export function needsAccount(configs: TriggerConfigInput[]): string | null {
	const personal = configs.find((config) => PERSONAL_KINDS.has(config.kind));
	if (personal)
		return `A group's Dev has no accounts of its own, so it cannot use a ${personal.kind} trigger: use a member's Dev`;
	return configs.some(usesMe)
		? 'A group\'s Dev has no accounts of its own, so a trigger cannot name "me"'
		: null;
}
