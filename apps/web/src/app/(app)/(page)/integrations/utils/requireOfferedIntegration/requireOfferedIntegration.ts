import {
	type IntegrationProvider,
	isIntegrationOffered,
} from "@superset/shared/integrations";
import { notFound } from "next/navigation";
import { cache } from "react";

import { posthogServer } from "@/lib/posthog-server";
import { requireSession } from "../../../../utils/requireSession";
import { loadTriggerFlagPayload } from "../loadTriggerFlagPayload";

const getTriggerFlagPayload = cache(() =>
	loadTriggerFlagPayload({
		getSession: requireSession,
		readFlagPayload: (...args) => posthogServer.getFeatureFlagPayload(...args),
	}),
);

/**
 * 404s a provider page the caller isn't offered. The index never links to
 * it, and a page the flag hides shouldn't be one URL away; a failed flag
 * lookup reads as not offered, the same as everywhere else the flag is read.
 */
export async function requireOfferedIntegration(
	provider: IntegrationProvider,
): Promise<void> {
	if (!isIntegrationOffered(provider, await getTriggerFlagPayload())) {
		notFound();
	}
}
