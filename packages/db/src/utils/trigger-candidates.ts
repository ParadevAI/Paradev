import { and, eq, isNull, or } from "drizzle-orm";
import { db } from "../client";
import {
	type AutomationTriggerKind,
	automations,
	automationTriggers,
} from "../schema";
import { automationActorId } from "./automation-actor";

/** The triggers of enabled automations an event may satisfy, each with the person its automation acts as. */
export function findTriggerCandidates(params: {
	organizationId: string;
	kind: AutomationTriggerKind;
	automationId?: string;
	triggerId?: string;
	ownerUserId?: string;
	integrationConnectionId?: string | null;
}) {
	return db
		.select({
			triggerId: automationTriggers.id,
			config: automationTriggers.config,
			connectionId: automationTriggers.connectionId,
			automationId: automations.id,
			ownerUserId: automationActorId,
		})
		.from(automationTriggers)
		.innerJoin(automations, eq(automations.id, automationTriggers.automationId))
		.where(
			and(
				eq(automationTriggers.organizationId, params.organizationId),
				eq(automationTriggers.kind, params.kind),
				eq(automations.enabled, true),
				params.automationId
					? eq(automations.id, params.automationId)
					: undefined,
				params.triggerId
					? eq(automationTriggers.id, params.triggerId)
					: undefined,
				params.ownerUserId
					? eq(automationActorId, params.ownerUserId)
					: undefined,
				params.integrationConnectionId
					? or(
							isNull(automationTriggers.connectionId),
							eq(
								automationTriggers.connectionId,
								params.integrationConnectionId,
							),
						)
					: isNull(automationTriggers.connectionId),
			),
		);
}
