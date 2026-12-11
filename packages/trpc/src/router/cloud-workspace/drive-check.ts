import * as Sentry from "@sentry/core";
import { db } from "@superset/db/client";
import { cloudWorkspaces, environments } from "@superset/db/schema";
import {
	SANDBOX_TEMPLATE_DRIVE_PATTERN,
	sandboxAgentToolsDrive,
} from "@superset/shared/sandbox/contract";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { listProjectDrives } from "../../lib/sandbox";
import { currentBundleSha } from "../environment/current-bundle";

/** A newer row may still be forking its drive. */
const SETTLE_MS = 60 * 60 * 1000;
const MAX_IDS_REPORTED = 20;

interface Mounter {
	region: string;
	bundleSha: string;
	sourceRef: string;
	drive: string | null;
}

export interface DriveCheckDeps {
	/** Live workspaces made before `createdBefore`, each with its environment. */
	workspaces: (createdBefore: Date) => Promise<(Mounter & { id: string })[]>;
	/** Environments that are not archived: a new workspace can still be made on them. */
	environments: () => Promise<Omit<Mounter, "drive">[]>;
	currentBundleSha: () => Promise<string>;
	driveNames: () => Promise<string[]>;
	now: () => number;
}

const defaultDeps: DriveCheckDeps = {
	workspaces: (createdBefore) =>
		db
			.select({
				id: cloudWorkspaces.id,
				drive: cloudWorkspaces.workspaceDrive,
				region: environments.region,
				bundleSha: environments.bundleSha,
				sourceRef: environments.sourceRef,
			})
			.from(cloudWorkspaces)
			.innerJoin(
				environments,
				eq(environments.id, cloudWorkspaces.environmentId),
			)
			.where(
				and(
					inArray(cloudWorkspaces.status, ["ready", "awake", "asleep"]),
					isNull(cloudWorkspaces.deletedAt),
					lt(cloudWorkspaces.createdAt, createdBefore),
				),
			),
	environments: () =>
		db
			.select({
				region: environments.region,
				bundleSha: environments.bundleSha,
				sourceRef: environments.sourceRef,
			})
			.from(environments)
			.where(isNull(environments.archivedAt)),
	currentBundleSha,
	driveNames: async () => (await listProjectDrives()).map((d) => d.name),
	now: Date.now,
};

/** Alerts, and changes nothing, when a drive a live workspace or environment mounts is gone. */
export async function checkDrivesExist(deps = defaultDeps) {
	const [rows, envs, newestBundle, names] = await Promise.all([
		deps.workspaces(new Date(deps.now() - SETTLE_MS)),
		deps.environments(),
		deps.currentBundleSha(),
		deps.driveNames(),
	]);
	const existing = new Set(names);
	// The same choice the claim makes: a drive box or a template-drive source runs today's bundle.
	const agentsOf = ({ region, bundleSha, sourceRef, drive }: Mounter) =>
		sandboxAgentToolsDrive(
			region,
			drive || SANDBOX_TEMPLATE_DRIVE_PATTERN.test(sourceRef)
				? newestBundle
				: bundleSha,
		);
	const withDrive = rows.filter((row) => row.drive);
	const missingWorkspaces = withDrive.filter(
		(row) => !existing.has(row.drive ?? ""),
	);
	const agentDrives = new Set(
		[...rows, ...envs.map((env) => ({ ...env, drive: null }))].map(agentsOf),
	);
	const missingAgentDrives = [...agentDrives].filter((d) => !existing.has(d));
	const result = {
		workspaceDrives: withDrive.length,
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
