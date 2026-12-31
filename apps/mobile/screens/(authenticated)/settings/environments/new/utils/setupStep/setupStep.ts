import { neverLoaded } from "@/lib/query";
import { type SyncAnswer, syncAnswer } from "../syncAnswer";
import type { AwaitedSync, SyncedInstallation } from "../syncPollMs";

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
			/** Whether an empty list is an answer. */
			sync: SyncAnswer;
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
	awaited,
	syncAllowed,
}: {
	usage: Read<{ used: number; limit: number | null } | null>;
	github: Read<{
		installations: readonly SyncedInstallation[];
		repositories: readonly Repository[];
	}> & { dataUpdatedAt: number; isError: boolean };
	awaited: AwaitedSync | null;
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
		// The App may be installed since the last answer.
		if (github.isError) return { kind: "failed", read: "github" };
		if (neverLoaded(syncAllowed)) {
			return { kind: "failed", read: "syncAllowed" };
		}
		return syncAllowed.data === undefined
			? { kind: "loading" }
			: { kind: "connect", inPlan: syncAllowed.data };
	}
	if (repositories.length > 0) {
		return { kind: "pick", repositories, sync: "synced" };
	}
	const sync = syncAnswer(installations, awaited, github.dataUpdatedAt);
	const cannotFinish = sync === "loading" && github.isError;
	return { kind: "pick", repositories, sync: cannotFinish ? "failed" : sync };
}
