import { neverLoaded } from "@/lib/query";
import { isFirstSyncRunning } from "../syncPollMs";

interface Read<T> {
	data: T | undefined;
	errorUpdateCount: number;
}

export type SetupStep<Repository> =
	| { kind: "loading" }
	| { kind: "limit"; used: number; limit: number }
	| { kind: "failed"; read: "github" | "syncAllowed" }
	| { kind: "connect"; inPlan: boolean }
	| {
			kind: "pick";
			repositories: readonly Repository[];
			/** The first sync is still running, so an empty list is not an answer yet. */
			isFirstSync: boolean;
	  };

/**
 * What the create screen shows. The API refuses a create past the limit, so a
 * limit that could not be read holds nothing back. The install page sends an
 * organization that may not sync to a page that sells a plan, which the app
 * must not open, so installing waits for that answer.
 */
export function setupStep<Repository>({
	usage,
	github,
	syncAllowed,
}: {
	usage: Read<{ used: number; limit: number | null } | null>;
	github: Read<{
		installations: readonly { lastSyncedAt: Date | null; createdAt: Date }[];
		repositories: readonly Repository[];
	}> & { dataUpdatedAt: number };
	syncAllowed: Read<boolean>;
}): SetupStep<Repository> {
	const limit = usage.data?.limit ?? null;
	if (usage.data && limit !== null && usage.data.used >= limit) {
		return { kind: "limit", used: usage.data.used, limit };
	}
	if (neverLoaded(github)) return { kind: "failed", read: "github" };
	if (!github.data || (usage.data === undefined && !neverLoaded(usage))) {
		return { kind: "loading" };
	}
	const { installations, repositories } = github.data;
	if (installations.length === 0) {
		if (neverLoaded(syncAllowed)) {
			return { kind: "failed", read: "syncAllowed" };
		}
		return syncAllowed.data === undefined
			? { kind: "loading" }
			: { kind: "connect", inPlan: syncAllowed.data };
	}
	return {
		kind: "pick",
		repositories,
		isFirstSync:
			repositories.length === 0 &&
			installations.some((installation) =>
				isFirstSyncRunning(installation, github.dataUpdatedAt),
			),
	};
}
