import type { TriggerConfigInput } from "@superset/shared/automation-triggers";
import { appName } from "../triggerCatalogue";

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

const NONE: ReadonlySet<string> = new Set();

/** Apps whose plugin and triggers use one connection, so that a member who turns the plugin on lends it to both. */
const LENDABLE = new Set<string>(["gmail", "slack"]);

const instead = (kind: string) =>
	LENDABLE.has(kind)
		? `a member of the group can turn on their own ${appName(kind)} plugin for this Dev on the chat's Plugins page`
		: "use a member's Dev";

/**
 * Why a Dev without an owner cannot have a trigger of this kind at all, or null. `lent`: the apps whose account a member
 * lends it.
 */
export const needsOwner = (
	kind: string,
	lent: Pick<ReadonlySet<string>, "has"> = NONE,
): string | null =>
	PERSONAL_KINDS.has(kind) && !lent.has(kind)
		? `A group's Dev has no accounts of its own, so it cannot use a ${kind} trigger: ${instead(kind)}`
		: null;

/**
 * Why a Dev without an owner cannot have these triggers, or null: they match on
 * a person's own account, so without one they would never fire.
 */
export function needsAccount(
	configs: TriggerConfigInput[],
	lent: Pick<ReadonlySet<string>, "has"> = NONE,
): string | null {
	for (const { kind } of configs) {
		const reason = needsOwner(kind, lent);
		if (reason) return reason;
	}
	const me = configs.find((config) => usesMe(config) && !lent.has(config.kind));
	return me
		? `A group's Dev has no accounts of its own, so a trigger cannot name "me": ${instead(me.kind)}`
		: null;
}
