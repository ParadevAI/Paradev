import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountRowActions } from "../../components/AccountRow";

export function rowButton(
	account: UsageAccount,
	actions: AccountRowActions | undefined,
): "reconnect" | null {
	const signedOut =
		account.status === "signed_out" || account.status === "token_expired";
	return signedOut && actions?.onReconnect ? "reconnect" : null;
}
