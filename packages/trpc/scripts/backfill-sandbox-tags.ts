import { db } from "@superset/db/client";
import {
	cloudWorkspaces,
	environmentBuilds,
	environments,
} from "@superset/db/schema";
import { SANDBOX_KINDS, sandboxTags } from "@superset/shared/sandbox/contract";
import { APIError, Sandbox } from "@vercel/sandbox";
import { and, eq, isNull } from "drizzle-orm";
import { buildBoxNameFor } from "../src/lib/sandbox/environment-build/environment-build";

/**
 * Adds the tags the product gives a new sandbox to the ones made before it:
 * every cloud workspace's box, every box an environment build ran in or
 * kept as a golden, and every environment's current golden. A tag a box
 * already has is kept and a value the rows disagree with is listed, except
 * that kind environment becomes internal where the rows say internal. Fills
 * `environment_builds.provider_sandbox_id` on builds that started before the column.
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
// The environment the release builds: the golden it forks now is platform cost.
const internalEnvironmentId = process.env.SUPERSET_INTERNAL_ENVIRONMENT_ID;
if (!token || !teamId || !projectId || !internalEnvironmentId) {
	console.error(
		"VERCEL_SANDBOX_TOKEN, VERCEL_SANDBOX_TEAM_ID, VERCEL_SANDBOX_PROJECT_ID and SUPERSET_INTERNAL_ENVIRONMENT_ID are required",
	);
	process.exit(64);
}
const credentials = { token, teamId, projectId };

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
		providerSandboxId: environmentBuilds.providerSandboxId,
		goldenDeletedAt: environmentBuilds.goldenDeletedAt,
	})
	.from(environmentBuilds);

/** A build's own box; a `promote` row records a golden saved from a workspace, not a box it made. */
function boxOf(build: (typeof buildRows)[number]): string | null {
	if (build.trigger === "promote") return null;
	if (build.providerSandboxId) return build.providerSandboxId;
	if (build.goldenRef) return build.goldenRef;
	return build.trigger === "release" ? null : buildBoxNameFor(build);
}

const internalTags = (organizationId: string) =>
	sandboxTags({ kind: SANDBOX_KINDS.internal, organizationId });
const goldenTags = (environmentId: string, organizationId: string) =>
	sandboxTags({
		kind: SANDBOX_KINDS.environment,
		organizationId,
		environmentId,
	});

// Later sources win: a build row adds its build id to the golden it made.
const targets = new Map<string, Record<string, string>>();
for (const row of environmentRows) {
	targets.set(
		row.sourceRef,
		row.id === internalEnvironmentId
			? internalTags(row.organizationId)
			: goldenTags(row.id, row.organizationId),
	);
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
			? internalTags(build.organizationId)
			: sandboxTags({
					kind: SANDBOX_KINDS.environment,
					organizationId: build.organizationId,
					environmentId: build.environmentId,
					buildId: build.id,
				}),
	);
}
for (const row of workspaceRows) {
	targets.set(
		row.providerSandboxId,
		sandboxTags({
			kind: SANDBOX_KINDS.workspace,
			organizationId: row.organizationId,
			workspaceId: row.id,
			userId: row.createdByUserId,
		}),
	);
}

const listed = new Map<string, Record<string, string>>();
for await (const sandbox of await Sandbox.list({ ...credentials, limit: 50 })) {
	listed.set(sandbox.name, sandbox.tags ?? {});
}

const counts = {
	tagged: 0,
	alreadyTagged: 0,
	gone: 0,
	named: 0,
	madeInternal: 0,
};
const disagreements: string[] = [];
for (const [name, wanted] of targets) {
	const current = listed.get(name);
	if (!current) {
		counts.gone++;
		continue;
	}
	const makeInternal =
		current.kind === SANDBOX_KINDS.environment &&
		wanted.kind === SANDBOX_KINDS.internal;
	const missing = Object.entries(wanted).filter(([key]) => !(key in current));
	for (const [key, value] of Object.entries(wanted)) {
		if (key === "kind" && makeInternal) continue;
		if (key in current && current[key] !== value) {
			disagreements.push(`${name} ${key}=${current[key]}, rows say ${value}`);
		}
	}
	if (missing.length === 0 && !makeInternal) {
		counts.alreadyTagged++;
		continue;
	}
	const tags = {
		...Object.fromEntries(missing),
		...current,
		...(makeInternal ? { kind: SANDBOX_KINDS.internal } : {}),
	};
	if (makeInternal) {
		console.log(
			`kind ${name}: ${SANDBOX_KINDS.environment} -> ${SANDBOX_KINDS.internal}`,
		);
	}
	if (missing.length > 0) {
		console.log(
			`tags ${name} (kind=${current.kind ?? "none"}): add ${missing.map(([key, value]) => `${key}=${value}`).join(", ")}`,
		);
	}
	if (apply) {
		try {
			const sandbox = await Sandbox.get({
				...credentials,
				name,
				resume: false,
			});
			await sandbox.update({ tags });
		} catch (error) {
			if (!(error instanceof APIError && error.response.status === 404)) {
				throw error;
			}
			counts.gone++;
			continue;
		}
	}
	counts.tagged++;
	if (makeInternal) counts.madeInternal++;
}

for (const build of buildRows) {
	const box = boxOf(build);
	if (build.providerSandboxId || !box) continue;
	console.log(
		`provider_sandbox_id ${build.id} (${build.trigger}): null -> ${box}`,
	);
	if (apply) {
		await db
			.update(environmentBuilds)
			.set({ providerSandboxId: box })
			.where(
				and(
					eq(environmentBuilds.id, build.id),
					isNull(environmentBuilds.providerSandboxId),
				),
			);
	}
	counts.named++;
}

const unaccounted = [...listed]
	.filter(([name]) => !targets.has(name))
	.map(([name, tags]) => `${name} ${JSON.stringify(tags)}`);

console.log(
	`${apply ? "tagged" : "to tag"}: ${counts.tagged} (kind environment -> internal: ${counts.madeInternal}), already tagged: ${counts.alreadyTagged}, row without a sandbox: ${counts.gone}`,
);
console.log(
	`${apply ? "named" : "to name"} (environment_builds.provider_sandbox_id): ${counts.named}`,
);
console.log(`tags kept although the rows disagree: ${disagreements.length}`);
for (const line of disagreements) console.log(`  ${line}`);
console.log(`sandboxes no row accounts for: ${unaccounted.length}`);
for (const line of unaccounted) console.log(`  ${line}`);
