import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { useState } from "react";

export function useRespond({
	approval,
	onRespond,
	openLink,
}: {
	approval: ApprovalRequest;
	onRespond:
		| ((approvalId: string, decision: Decision) => Promise<void>)
		| undefined;
	/** Resolves to whether the link opened. */
	openLink: (url: string) => Promise<boolean>;
}) {
	const [sending, setSending] = useState(false);

	const respond = async (decision: Decision) => {
		if (!onRespond) return;
		setSending(true);
		try {
			const url = decision.type === "accept" ? approval.link?.url : undefined;
			if (url !== undefined && !(await openLink(url))) return;
			await onRespond(approval.id, decision);
		} finally {
			setSending(false);
		}
	};

	return { respond, sending };
}
