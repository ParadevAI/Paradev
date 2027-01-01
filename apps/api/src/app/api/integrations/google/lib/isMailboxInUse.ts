import type { SelectConnection } from "@superset/db/schema";
import { findTriggerCandidates } from "@superset/db/utils";
import { routinesWatchAccount } from "@superset/trpc/agent-routines";

/** Must stay as wide as dispatch: a mailbox this rejects is never read. */
export async function isMailboxInUse(
	connection: SelectConnection,
): Promise<boolean> {
	const account = {
		organizationId: connection.organizationId,
		ownerUserId: connection.connectedByUserId,
		integrationConnectionId: connection.id,
	};
	const triggers = await findTriggerCandidates({ ...account, kind: "gmail" });
	if (triggers.length > 0) return true;
	return routinesWatchAccount({ ...account, provider: "gmail" });
}
