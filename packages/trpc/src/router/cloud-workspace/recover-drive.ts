import { db } from "@superset/db/client";
import {
	cloudWorkspaceBoots,
	cloudWorkspaces,
	openBoot,
} from "@superset/db/schema";
import { and, eq, isNull, sql } from "drizzle-orm";
import { recoverDrive } from "../../lib/sandbox/recover-drive";
import { sandboxExists } from "../../lib/sandbox/vercel";
import { nextSandboxNameFor } from "./provision";

export async function recoverWorkspaceDrive(
	id: string,
	drive: string,
	apply: boolean,
) {
	const eligible = and(
		eq(cloudWorkspaces.id, id),
		eq(cloudWorkspaces.provider, "vercel"),
		eq(cloudWorkspaces.status, "asleep"),
		isNull(cloudWorkspaces.deletedAt),
		eq(cloudWorkspaces.workspaceDrive, drive),
		sql`not exists (select 1 from ${cloudWorkspaceBoots} where ${cloudWorkspaceBoots.cloudWorkspaceId} = ${cloudWorkspaces.id} and ${openBoot(cloudWorkspaceBoots)})`,
	);
	const [row] = await db
		.select({
			box: cloudWorkspaces.providerSandboxId,
			version: sql<string>`xmin::text`,
		})
		.from(cloudWorkspaces)
		.where(eligible);
	if (!row || (await sandboxExists(row.box))) {
		throw new Error(
			"Expected an idle, asleep workspace with a missing sandbox and the specified drive",
		);
	}
	await recoverDrive(
		id,
		drive,
		apply
			? async (replacement, backup) => {
					console.log({ replacement, backup });
					const [changed] = await db
						.update(cloudWorkspaces)
						.set({
							workspaceDrive: replacement,
							providerSandboxId: nextSandboxNameFor(id),
							sandboxUrl: null,
						})
						.where(
							and(
								eligible,
								eq(cloudWorkspaces.providerSandboxId, row.box),
								sql`xmin::text = ${row.version}`,
							),
						)
						.returning({ id: cloudWorkspaces.id });
					if (!changed) throw new Error("Workspace changed during recovery");
				}
			: undefined,
	);
}
