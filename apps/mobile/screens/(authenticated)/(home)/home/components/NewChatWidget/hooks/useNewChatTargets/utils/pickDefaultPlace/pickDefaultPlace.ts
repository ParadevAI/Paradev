import { compareDesc } from "date-fns";

interface Place {
	id: string;
	kind: "host" | "cloud";
	isOnline: boolean;
}

/**
 * Where a new session runs before the user has picked: the place of the most
 * recently updated workspace, else the first online machine, else Cloud.
 * Places in Home's filter come before the rest.
 */
export function pickDefaultPlace<T extends Place>({
	places,
	inScope,
	workspaces,
}: {
	places: readonly T[];
	inScope: ReadonlySet<string>;
	workspaces: readonly { placeId: string; updatedAt: Date }[];
}): T | null {
	const usable = places.filter((place) => place.isOnline);
	const scoped = usable.filter((place) => inScope.has(place.id));
	const candidates = scoped.length > 0 ? scoped : usable;

	const recent = [...workspaces].sort((a, b) =>
		compareDesc(a.updatedAt, b.updatedAt),
	);
	for (const workspace of recent) {
		const match = candidates.find((place) => place.id === workspace.placeId);
		if (match) return match;
	}
	return (
		candidates.find((place) => place.kind === "host") ?? candidates[0] ?? null
	);
}
