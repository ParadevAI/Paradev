import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountRowActions } from "../../components/AccountRow";

export function rowButton(
	account: UsageAccount,
	actions: AccountRowActions | undefined,
): "make-default" | "reconnect" | null {
	if (!actions) return null;
	const signedOut =
		account.status === "signed_out" || account.status === "token_expired";
	if (signedOut) return actions.onReconnect ? "reconnect" : null;
	return account.isDefault ? null : "make-default";
}
