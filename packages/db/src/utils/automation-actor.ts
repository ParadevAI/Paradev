import { type SQL, sql } from "drizzle-orm";
import { automations, chatsAgents } from "../schema";

/**
 * The person an automation acts as: its owner, or for one that targets a Dev the
 * Dev's owner. Null for a group's Dev, which acts as nobody.
 */
export const automationActorId: SQL<string | null> = sql<
	string | null
>`case when ${automations.devAgentId} is null then ${automations.ownerUserId} else (select ${chatsAgents.ownerUserId} from ${chatsAgents} where ${chatsAgents.id} = ${automations.devAgentId}) end`;
