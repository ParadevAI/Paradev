import {
	FILE_SWEEP_JOB_PATH,
	sweepOrphanFiles,
	sweepPendingFiles,
} from "@superset/trpc/file-sweep";
import { sweepOrganizationPluginBundles } from "@superset/trpc/lib/organization-plugins";
import { verifyQstashRequest } from "@/lib/verifyQstash";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * Daily. A `pending` row is an upload whose `complete` never came — the
 * client died mid-PUT, or verification failed after the object landed — and
 * after a day it is never completing. A `ready` row nothing references
 * belonged to a deleted parent whose inline cleanup did not finish. An
 * organization plugin bundle or icon nothing points at belonged to a removed source
 * or a deleted organization.
 */
export async function sweepFiles(): Promise<Response> {
	const pending = await sweepPendingFiles();
	const orphans = await sweepOrphanFiles();
	const pluginBundles = await sweepOrganizationPluginBundles();
	return Response.json({
		pending: pending.swept,
		orphans: orphans.swept,
		pluginBundles: pluginBundles.swept,
	});
}

export async function POST(request: Request): Promise<Response> {
	const rejected = await verifyQstashRequest(
		request,
		await request.text(),
		FILE_SWEEP_JOB_PATH,
	);
	return rejected ?? sweepFiles();
}
