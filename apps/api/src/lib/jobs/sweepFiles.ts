import { sweepOrphanFiles, sweepPendingFiles } from "@superset/trpc/file-sweep";
import { sweepOrganizationPluginBundles } from "@superset/trpc/lib/organization-plugins";

/**
 * Hourly, 500 rows of each kind a run. A `pending` row is an upload whose `complete` never came — the
 * client died mid-PUT, or verification failed after the object landed — and
 * after a day it is never completing. A `ready` row nothing references
 * belonged to a deleted parent whose inline cleanup did not finish. An
 * organization plugin bundle or icon nothing points at belonged to a removed source
 * or a deleted organization.
 */
export async function sweepFiles() {
	const pending = await sweepPendingFiles();
	const orphans = await sweepOrphanFiles();
	const pluginBundles = await sweepOrganizationPluginBundles();
	return {
		pending: pending.swept,
		orphans: orphans.swept,
		pluginBundles: pluginBundles.swept,
	};
}
