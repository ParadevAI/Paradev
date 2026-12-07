import type { ViewerProfile } from "@superset/trpc/leaderboard-types";

export type { ViewerProfile };

let inflight: Promise<ViewerProfile | null> | null = null;

/**
 * Same-origin, so the session cookie never has to cross to the API. The viewer
 * only drives cosmetics (your own row highlighted), so every failure resolves
 * to null and degrades to "no highlight" instead of breaking the board.
 */
export function fetchViewer(): Promise<ViewerProfile | null> {
	inflight ??= fetch("/api/leaderboard/viewer", { cache: "no-store" })
		.then((response) =>
			response.ok ? (response.json() as Promise<ViewerProfile | null>) : null,
		)
		.catch(() => null)
		.finally(() => {
			inflight = null;
		});

	return inflight;
}
