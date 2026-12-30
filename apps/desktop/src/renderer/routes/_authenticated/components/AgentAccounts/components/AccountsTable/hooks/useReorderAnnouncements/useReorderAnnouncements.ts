import type { Announcements, UniqueIdentifier } from "@dnd-kit/core";
import { useLingui } from "@lingui/react/macro";
import {
	type AgentAccount,
	agentAccountName,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

/** What a screen reader hears while a row is dragged with the keyboard. */
export function useReorderAnnouncements(
	accounts: readonly AgentAccount[],
	hideEmails: boolean,
) {
	const { t } = useLingui();
	const total = accounts.length;
	const describe = (id: UniqueIdentifier) => {
		const index = accounts.findIndex((account) => account.accountKey === id);
		const account = accounts[index];
		const shown = account ? agentAccountName(account) : null;
		const name =
			shown && !(hideEmails && shown.includes("@"))
				? shown
				: account
					? QUOTA_AGENT_LABELS[account.agent]
					: "";
		return { name, position: index + 1 };
	};
	const placed = (id: UniqueIdentifier | undefined) => {
		if (id === undefined) return undefined;
		const { name, position } = describe(id);
		return t({ message: `${name} is at position ${position} of ${total}.` });
	};
	const announcements: Announcements = {
		onDragStart: ({ active }) => {
			const { name } = describe(active.id);
			return t({ message: `Picked up ${name}.` });
		},
		onDragOver: ({ active, over }) => {
			if (!over) return undefined;
			const { name } = describe(active.id);
			const { position } = describe(over.id);
			return t({ message: `${name} is at position ${position} of ${total}.` });
		},
		onDragEnd: ({ active }) => placed(active.id),
		onDragCancel: ({ active }) => {
			const { name } = describe(active.id);
			return t({ message: `${name} was put back.` });
		},
	};
	return {
		announcements,
		screenReaderInstructions: {
			draggable: t({
				message:
					"To pick up an account, press Space or Enter. Use the arrow keys to move it, Space or Enter to drop it, and Escape to cancel.",
			}),
		},
	};
}
