import { isMachineSize } from "@superset/shared/billing";

/** A server newer than this build can offer a size it has no name for. */
export function knownSizes<T extends { name: string }>(
	sizes: readonly T[],
): T[] {
	return sizes.filter(({ name }) => isMachineSize(name));
}
