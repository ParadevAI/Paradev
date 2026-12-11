import { useCallback, useRef } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reconnectedAccount } from "../../utils/reconnectedAccount";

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

	const finish = useCallback(async (): Promise<{
		account: RouterAccount;
		madeDefault: boolean;
	} | null> => {
		const target = pending.current;
		pending.current = null;
		if (!target || !hostUrl) return null;
		const client = getHostServiceClientByUrl(hostUrl).agentRouter;
		const { accounts } = await client.accounts.query();
		const fresh = reconnectedAccount(target.account, target.knownIds, accounts);
		if (!fresh) return null;
		const madeDefault = target.account.isDefault;
		if (madeDefault) await client.setDefault.mutate({ id: fresh.id });
		await client.remove.mutate({ id: target.account.id });
		return { account: fresh, madeDefault };
	}, [hostUrl]);

	return { start, cancel, finish };
}
