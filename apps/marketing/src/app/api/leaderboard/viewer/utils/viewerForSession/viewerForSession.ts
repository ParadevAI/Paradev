import type { ViewerProfile } from "@superset/trpc/leaderboard-types";

interface ViewerSession {
	user: { id: string; deletionRequestedAt?: Date | null };
}

export async function viewerForSession(
	session: ViewerSession | null,
	lookup: (userId: string) => Promise<ViewerProfile | null>,
): Promise<ViewerProfile | null> {
	if (!session || session.user.deletionRequestedAt) return null;
	return lookup(session.user.id);
}
