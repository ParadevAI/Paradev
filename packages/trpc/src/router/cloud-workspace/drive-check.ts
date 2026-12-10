import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	DRIVE_VERSION,
	environments,
} from "@superset/db/schema";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { and, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { listProjectDrives } from "../../lib/sandbox";
import { currentBundleSha } from "../environment/current-bundle";

/** A newer row may still be forking its drive. */
const SETTLE_MS = 60 * 60 * 1000;
const MAX_IDS_REPORTED = 20;

export interface DriveCheckDeps {
	workspaceDrives: (
		createdBefore: Date,
	) => Promise<{ id: string; drive: string }[]>;
	environments: () => Promise<
		{ region: string; bundleSha: string; version: number }[]
	>;
	currentBundleSha: () => Promise<string>;
	driveNames: () => Promise<string[]>;
	now: () => number;
}

const defaultDeps: DriveCheckDeps = {
	workspaceDrives: async (createdBefore) =>
		(
			await db
				.select({
					id: cloudWorkspaces.id,
					drive: cloudWorkspaces.workspaceDrive,
				})
				.from(cloudWorkspaces)
				.where(
					and(
						eq(cloudWorkspaces.version, DRIVE_VERSION),
						inArray(cloudWorkspaces.status, ["ready", "awake", "asleep"]),
						isNull(cloudWorkspaces.deletedAt),
						isNotNull(cloudWorkspaces.workspaceDrive),
						lt(cloudWorkspaces.createdAt, createdBefore),
					),
				)
		).flatMap((row) => (row.drive ? [{ id: row.id, drive: row.drive }] : [])),
	environments: () =>
		db
			.select({
				region: environments.region,
				bundleSha: environments.bundleSha,
				version: environments.version,
			})
			.from(environments)
			.where(isNull(environments.archivedAt)),
	currentBundleSha,
	driveNames: async () => (await listProjectDrives()).map((d) => d.name),
	now: Date.now,
};

/** Alerts when a live drive workspace's drive or an environment's agent-tools drive is gone. */
export async function checkDrivesExist(deps = defaultDeps) {
	const [rows, envs, newestBundle] = await Promise.all([
		deps.workspaceDrives(new Date(deps.now() - SETTLE_MS)),
		deps.environments(),
		deps.currentBundleSha(),
	]);
	const existing = new Set(await deps.driveNames());
	const missingWorkspaces = rows.filter((row) => !existing.has(row.drive));
	// A box mounts its environment's bundle's agents; a drive workspace's, the newest bundle's.
	const agentDrives = new Set(
		envs.flatMap(({ region, bundleSha, version }) => [
			sandboxAgentToolsDrive(region, bundleSha),
			...(version >= DRIVE_VERSION
				? [sandboxAgentToolsDrive(region, newestBundle)]
				: []),
		]),
	);
	const missingAgentDrives = [...agentDrives].filter((d) => !existing.has(d));
	const result = {
		workspaceDrives: rows.length,
		workspaceDrivesMissing: missingWorkspaces.length,
		agentDrives: agentDrives.size,
		agentDrivesMissing: missingAgentDrives.length,
	};
	if (missingWorkspaces.length || missingAgentDrives.length) {
		Sentry.captureMessage("Cloud drives missing", {
			level: "error",
			extra: {
				...result,
				missingWorkspaceIds: missingWorkspaces
					.slice(0, MAX_IDS_REPORTED)
					.map((row) => row.id),
				missingAgentDrives,
			},
		});
	}
	return result;
}
