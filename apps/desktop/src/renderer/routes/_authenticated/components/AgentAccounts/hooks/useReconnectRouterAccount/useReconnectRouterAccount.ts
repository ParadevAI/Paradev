import { useCallback, useRef } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reconnectedAccount } from "../../utils/reconnectedAccount";

/**
 * Signing a signed-out account in again adds a new router account. This one
 * takes the old one's place: it becomes the default when the old one was, and
 * the old one is removed.
 */
export function useReconnectRouterAccount(hostUrl: string | null) {
	const pending = useRef<{
		account: RouterAccount;
		knownIds: ReadonlySet<string>;
	} | null>(null);

	const start = useCallback(
		(account: RouterAccount, accounts: RouterAccount[]) => {
			pending.current = {
				account,
				knownIds: new Set(accounts.map(({ id }) => id)),
			};
		},
		[],
	);

	const cancel = useCallback(() => {
		pending.current = null;
	}, []);

	const finish = useCallback(async () => {
		const target = pending.current;
		pending.current = null;
		if (!target || !hostUrl) return;
		const client = getHostServiceClientByUrl(hostUrl).agentRouter;
		const { accounts } = await client.accounts.query();
		const fresh = reconnectedAccount(target.account, target.knownIds, accounts);
		if (!fresh) return;
		if (target.account.isDefault)
			await client.setDefault.mutate({ id: fresh.id });
		await client.remove.mutate({ id: target.account.id });
	}, [hostUrl]);

	return { start, cancel, finish };
}
