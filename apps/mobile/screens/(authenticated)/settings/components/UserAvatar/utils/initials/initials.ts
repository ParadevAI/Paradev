import { getInitials } from "@superset/shared/names";

export function initials(name: string): string {
	return getInitials(name) || "?";
}
