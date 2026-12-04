import type { SelectConnection } from "@superset/db/schema";
import { userError } from "../../../i18n-error";
import {
	AmbiguousConnectionError,
	userConnections,
} from "../../../lib/connectors";

/**
 * The caller's one live Linear connection, or the newest disconnected one so
 * the reconnect prompt still shows. More than one live connection is ambiguous.
 */
export async function resolveLinearConnection(
	organizationId: string,
	userId: string,
): Promise<SelectConnection | null> {
	const rows = await userConnections(organizationId, "linear", userId, {
		includeDisconnected: true,
	});
	const live = rows.filter((row) => !row.disconnectedAt);
	if (live.length > 1) {
		throw new AmbiguousConnectionError(
			"linear",
			live.map((row) => row.id),
		);
	}
	return live[0] ?? rows[0] ?? null;
}

export function rethrowAmbiguousLinearConnection(error: unknown): never {
	if (error instanceof AmbiguousConnectionError) {
		throw userError({
			code: "CONFLICT",
			message:
				"More than one Linear account is connected. Disconnect Linear and connect the account you want.",
			i18nKey: "serverError.plugins.ambiguousConnection",
			params: { connector: "Linear" },
		});
	}
	throw error;
}
