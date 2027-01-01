import { type SQL, sql } from "drizzle-orm";
import {
	automations,
	automationTriggers,
	chatsAgentPlugins,
	chatsAgents,
	connections,
	members,
} from "../schema";

/**
 * The person an automation acts as: its owner, or for one that targets a Dev the
 * Dev's owner. Null for a group's Dev, which has no owner: see `triggerActorId`.
 */
export const automationActorId: SQL<string | null> = sql<
	string | null
>`case when ${automations.devAgentId} is null then ${automations.ownerUserId} else (select ${chatsAgents.ownerUserId} from ${chatsAgents} where ${chatsAgents.id} = ${automations.devAgentId}) end`;

/**
 * The person a trigger acts as: `automationActorId`, or for a group's Dev the member who turned the trigger's app on
 * for it, while they are in the organization and the trigger names their account.
 */
export const triggerActorId: SQL<string | null> = sql<
	string | null
>`coalesce(${automationActorId}, (
	select ${chatsAgentPlugins.userId} from ${chatsAgentPlugins}
	inner join ${members} on ${members.userId} = ${chatsAgentPlugins.userId}
		and ${members.organizationId} = ${automations.organizationId}
		and ${members.createdAt} at time zone 'UTC' <= ${chatsAgentPlugins.createdAt}
	inner join ${connections} on ${connections.id} = ${automationTriggers.connectionId}
		and ${connections.ownerKind} = 'user'
		and ${connections.connectedByUserId} = ${chatsAgentPlugins.userId}
		and ${connections.id} = any(${chatsAgentPlugins.connectionIds})
	where ${chatsAgentPlugins.agentId} = ${automations.devAgentId}
		and ${chatsAgentPlugins.app} = ${automationTriggers.kind}::text
))`;
