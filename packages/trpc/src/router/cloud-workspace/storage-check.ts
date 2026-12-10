import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaces } from "@superset/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { SandboxUnavailableError, savedStateOf } from "../../lib/sandbox";
import { failCloudWorkspace } from "./transition";

const READS_AT_ONCE = 4;

type SavedBox = Pick<
	typeof cloudWorkspaces.$inferSelect,
	"id" | "organizationId" | "providerSandboxId"
>;

export interface StorageCheckDeps {
	savedBoxes: () => Promise<SavedBox[]>;
	savedStateOf: typeof savedStateOf;
	fail: typeof failCloudWorkspace;
}

const defaultDeps: StorageCheckDeps = {
	savedBoxes: () =>
		db
			.select({
				id: cloudWorkspaces.id,
				organizationId: cloudWorkspaces.organizationId,
				providerSandboxId: cloudWorkspaces.providerSandboxId,
			})
			.from(cloudWorkspaces)
			.where(
				and(
					eq(cloudWorkspaces.status, "asleep"),
					isNull(cloudWorkspaces.deletedAt),
					isNull(cloudWorkspaces.workspaceDrive),
				),
			),
	savedStateOf,
	fail: failCloudWorkspace,
};

/** Fails each asleep saved box whose files are gone, before its user opens it. */
export async function checkSavedBoxes(deps = defaultDeps) {
	const queue = await deps.savedBoxes();
	const counts = { checked: queue.length, expired: 0, gone: 0, unknown: 0 };
	const next = async () => {
		for (let row = queue.shift(); row; row = queue.shift()) {
			const state = await deps
				.savedStateOf(row.providerSandboxId)
				.catch(() => "unknown" as const);
			if (state === "saved") continue;
			counts[state]++;
			if (state === "unknown") continue;
			await deps.fail({
				scope: { cloudWorkspaceId: row.id, organizationId: row.organizationId },
				from: ["asleep"],
				box: row.providerSandboxId,
				reason: state === "expired" ? "snapshot_expired" : "sandbox_gone",
				error: new SandboxUnavailableError(row.providerSandboxId),
			});
		}
	};
	await Promise.all(Array.from({ length: READS_AT_ONCE }, next));
	if (counts.expired + counts.gone > 0) {
		Sentry.captureMessage("Saved cloud workspaces lost their files", {
			level: "error",
			extra: counts,
		});
	}
	return counts;
}
