import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environments,
} from "@superset/db/schema";
import {
	SANDBOX_KINDS,
	SANDBOX_TAG_KEYS,
} from "@superset/shared/sandbox/contract";
import { Sandbox } from "@vercel/sandbox";
import { and, eq, isNull } from "drizzle-orm";
import { buildBoxNameFor } from "../src/lib/sandbox/environment-build/environment-build";

/**
 * Writes the tags the product gives a new sandbox onto the ones made before
 * it: every cloud workspace's box, every box an environment build ran in or
 * kept as a golden, and every environment's current golden. Fills
 * `environment_builds.sandbox_name` on builds that started before the column.
 * Lists the sandboxes no row accounts for at the end.
 *
 * Reports what it would do unless `--apply` is passed. Safe to run again.
 *
 * Usage: VERCEL_SANDBOX_TOKEN=… VERCEL_SANDBOX_TEAM_ID=… VERCEL_SANDBOX_PROJECT_ID=… \
 *   SUPERSET_INTERNAL_ENVIRONMENT_ID=… \
 *   bun run packages/trpc/scripts/backfill-sandbox-tags.ts [--apply]
 */

const apply = process.argv.includes("--apply");

const token = process.env.VERCEL_SANDBOX_TOKEN;
const teamId = process.env.VERCEL_SANDBOX_TEAM_ID;
const projectId = process.env.VERCEL_SANDBOX_PROJECT_ID;
// The environment the release builds: its goldens are platform cost.
const internalEnvironmentId = process.env.SUPERSET_INTERNAL_ENVIRONMENT_ID;
if (!token || !teamId || !projectId || !internalEnvironmentId) {
	console.error(
		"VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID and SUPERSET_INTERNAL_ENVIRONMENT_ID are required",
	);
	process.exit(64);
}
const credentials = { token, teamId, projectId };
const { kind: KIND, organizationId: ORG } = SANDBOX_TAG_KEYS;

const workspaceRows = await db
	.select({
		id: cloudWorkspaces.id,
		organizationId: cloudWorkspaces.organizationId,
		createdByUserId: cloudWorkspaces.createdByUserId,
		providerSandboxId: cloudWorkspaces.providerSandboxId,
	})
	.from(cloudWorkspaces)
	.where(eq(cloudWorkspaces.provider, "vercel"));
const environmentRows = await db
	.select({
		id: environments.id,
		organizationId: environments.organizationId,
		sourceRef: environments.sourceRef,
	})
	.from(environments)
	.where(
		and(
			eq(environments.provider, "vercel"),
			eq(environments.sourceKind, "fork"),
		),
	);
const buildRows = await db
	.select({
		id: environmentBuilds.id,
		environmentId: environmentBuilds.environmentId,
		organizationId: environmentBuilds.organizationId,
		trigger: environmentBuilds.trigger,
		kind: environmentBuilds.kind,
		goldenRef: environmentBuilds.goldenRef,
		sandboxName: environmentBuilds.sandboxName,
		goldenDeletedAt: environmentBuilds.goldenDeletedAt,
	})
	.from(environmentBuilds);

/** A build's own box; a `promote` row records a golden saved from a workspace, not a box it made. */
function boxOf(build: (typeof buildRows)[number]): string | null {
	if (build.trigger === "promote") return null;
	if (build.sandboxName) return build.sandboxName;
	if (build.goldenRef) return build.goldenRef;
	return build.trigger === "release" ? null : buildBoxNameFor(build);
}

const goldenTags = (
	environmentId: string,
	organizationId: string,
): Record<string, string> =>
	environmentId === internalEnvironmentId
		? { [KIND]: SANDBOX_KINDS.internal, [ORG]: organizationId }
		: {
				[KIND]: SANDBOX_KINDS.environmentGolden,
				[ORG]: organizationId,
				[SANDBOX_TAG_KEYS.environmentId]: environmentId,
			};

// Later sources win: a build's box stays `environment_build` after it becomes the golden.
const targets = new Map<string, Record<string, string>>();
for (const row of environmentRows) {
	targets.set(row.sourceRef, goldenTags(row.id, row.organizationId));
}
for (const build of buildRows) {
	if (build.goldenDeletedAt) continue;
	if (build.trigger === "promote" && build.goldenRef) {
		targets.set(
			build.goldenRef,
			goldenTags(build.environmentId, build.organizationId),
		);
	}
	const box = boxOf(build);
	if (!box) continue;
	targets.set(
		box,
		build.trigger === "release"
			? goldenTags(build.environmentId, build.organizationId)
			: {
					[KIND]: SANDBOX_KINDS.environmentBuild,
					[ORG]: build.organizationId,
					[SANDBOX_TAG_KEYS.environmentId]: build.environmentId,
					[SANDBOX_TAG_KEYS.buildId]: build.id,
				},
	);
}
for (const row of workspaceRows) {
	targets.set(row.providerSandboxId, {
		[KIND]: SANDBOX_KINDS.workspace,
		[ORG]: row.organizationId,
		[SANDBOX_TAG_KEYS.workspaceId]: row.id,
		...(row.createdByUserId
			? { [SANDBOX_TAG_KEYS.userId]: row.createdByUserId }
			: {}),
	});
}

const sameTags = (a: Record<string, string>, b: Record<string, string>) =>
	JSON.stringify(Object.entries(a).sort()) ===
	JSON.stringify(Object.entries(b).sort());

const listed = new Map<string, Record<string, string>>();
for await (const sandbox of await Sandbox.list({ ...credentials, limit: 50 })) {
	listed.set(sandbox.name, sandbox.tags ?? {});
}

const counts = { tagged: 0, alreadyTagged: 0, gone: 0, named: 0 };
for (const [name, tags] of targets) {
	const current = listed.get(name);
	if (!current) {
		counts.gone++;
		continue;
	}
	if (sameTags(current, tags)) {
		counts.alreadyTagged++;
		continue;
	}
	console.log(
		`tags ${name}: ${JSON.stringify(current)} -> ${JSON.stringify(tags)}`,
	);
	if (apply) {
		const sandbox = await Sandbox.get({ ...credentials, name, resume: false });
		await sandbox.update({ tags });
	}
	counts.tagged++;
}

for (const build of buildRows) {
	const box = boxOf(build);
	if (build.sandboxName || !box) continue;
	console.log(`sandbox_name ${build.id} (${build.trigger}): null -> ${box}`);
	if (apply) {
		await db
			.update(environmentBuilds)
			.set({ sandboxName: box })
			.where(
				and(
					eq(environmentBuilds.id, build.id),
					isNull(environmentBuilds.sandboxName),
				),
			);
	}
	counts.named++;
}

const unaccounted = [...listed]
	.filter(([name]) => !targets.has(name))
	.map(([name, tags]) => `${name} ${JSON.stringify(tags)}`);

console.log(
	`${apply ? "tagged" : "to tag"}: ${counts.tagged}, already tagged: ${counts.alreadyTagged}, row without a sandbox: ${counts.gone}`,
);
console.log(
	`${apply ? "named" : "to name"} (environment_builds.sandbox_name): ${counts.named}`,
);
console.log(`sandboxes no row accounts for: ${unaccounted.length}`);
for (const line of unaccounted) console.log(`  ${line}`);
