import { useCallback, useRef } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { reconnectedAccount } from "../../utils/reconnectedAccount";

export function useReconnectRouterAccount(
	hostUrl: string | null,
	removeAccount: (id: string) => Promise<void>,
) {
	const pending = useRef<{
		account: RouterAccount;
		knownIds: ReadonlySet<string>;
		takesDefault: boolean;
	} | null>(null);

	const start = useCallback(
		(
			account: RouterAccount,
			accounts: RouterAccount[],
			takesDefault: boolean,
		) => {
			pending.current = {
				account,
				knownIds: new Set(accounts.map(({ id }) => id)),
				takesDefault,
			};
		},
		[],
	);

	const cancel = useCallback(() => {
		pending.current = null;
	}, []);

	const finish = useCallback(
		async (onDefaultMoved: (account: RouterAccount) => void) => {
			const target = pending.current;
			pending.current = null;
			if (!target || !hostUrl) return;
			const client = getHostServiceClientByUrl(hostUrl).agentRouter;
			const { accounts } = await client.accounts.query();
			const fresh = reconnectedAccount(
				target.account,
				target.knownIds,
				accounts,
			);
			if (!fresh) return;
			if (target.takesDefault) {
				await client.setDefault.mutate({ id: fresh.id });
				onDefaultMoved(fresh);
			}
			await removeAccount(target.account.id);
		},
		[hostUrl, removeAccount],
	);

	return { start, cancel, finish };
}
