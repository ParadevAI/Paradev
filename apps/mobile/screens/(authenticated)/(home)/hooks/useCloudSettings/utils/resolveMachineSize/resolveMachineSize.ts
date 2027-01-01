import type { MachineSize } from "@superset/shared/billing";

/**
 * The size a new cloud workspace gets. `picked` is null when it is the default. A saved
 * pick the plan no longer offers is ignored, but one is kept while the sizes
 * are not known, so a quick send does not lose it.
 */
export function resolveMachineSize({
	offered,
	saved,
	environmentSize,
	planDefault,
}: {
	/** Empty until the sizes load. */
	offered: MachineSize[];
	saved: MachineSize | null;
	environmentSize: MachineSize | null;
	planDefault: MachineSize | null;
}): { size: MachineSize | null; picked: MachineSize | null } {
	if (offered.length === 0) return { size: saved, picked: saved };
	const onOffer = (size: MachineSize | null) =>
		size !== null && offered.includes(size) ? size : null;
	const defaultSize = onOffer(environmentSize) ?? onOffer(planDefault);
	const size = onOffer(saved) ?? defaultSize;
	return { size, picked: size === defaultSize ? null : size };
}
