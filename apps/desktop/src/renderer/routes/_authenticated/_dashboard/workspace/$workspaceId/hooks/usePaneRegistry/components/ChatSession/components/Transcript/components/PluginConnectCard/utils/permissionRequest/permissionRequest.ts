import { accountIdentity } from "@superset/shared/account-labels";
import type { MissingPermission } from "@superset/shared/plugins/missing-permission";
import type { PluginPermissionRequest } from "../../components/PluginConnectCardView";

export function permissionRequest({
	plugin,
	connector,
	connectorLabel,
	connections,
	permission,
}: {
	plugin: string;
	connector: string;
	connectorLabel: string;
	connections: readonly {
		id: string;
		externalUserLabel?: string | null;
		externalAccountLabel?: string | null;
	}[];
	permission: MissingPermission & {
		refused: boolean;
		recovered: boolean;
		resumed: boolean;
	};
}): PluginPermissionRequest {
	const {
		connectionId,
		failedAt,
		grantedAt,
		recovered,
		refused,
		resumed,
		scopes,
	} = permission;
	const failed = connections.find(({ id }) => id === connectionId);
	const label = failed && accountIdentity(failed);
	return {
		plugin,
		connector,
		connectorLabel,
		connectUrl: null,
		reason: "missing_permission",
		accounts: label ? [{ connectionId, label, connectUrl: null }] : [],
		connectionId,
		grantedAt,
		failedAt,
		scopes,
		refused,
		recovered,
		resumed,
	};
}
