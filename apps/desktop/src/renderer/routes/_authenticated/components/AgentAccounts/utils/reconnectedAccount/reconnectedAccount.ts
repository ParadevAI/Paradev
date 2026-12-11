import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { isUsableRouterAccount } from "../routerUsageAccounts";

/** The account a sign-in added for a signed-out one, or null when the router renewed it in place. */
export function reconnectedAccount(
	signedOut: RouterAccount,
	knownIds: ReadonlySet<string>,
	accounts: RouterAccount[],
): RouterAccount | null {
	const current = accounts.find((account) => account.id === signedOut.id);
	if (current && isUsableRouterAccount(current)) return null;
	return (
		accounts.find(
			(account) =>
				!knownIds.has(account.id) &&
				account.agent === signedOut.agent &&
				account.kind === signedOut.kind &&
				isUsableRouterAccount(account),
		) ?? null
	);
}
