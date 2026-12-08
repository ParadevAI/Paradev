import { Trans } from "@lingui/react/macro";
import type { Decision } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { useFitsOneRow } from "../../../../hooks/useFitsOneRow";

export function DecisionButtons({
	onDecide,
}: {
	onDecide: (decision: Decision) => void;
}) {
	const [rowRef, oneRow] = useFitsOneRow();
	const buttons = [
		<Button
			key="decline"
			onClick={() => onDecide({ type: "decline" })}
			size="sm"
			variant="outline"
		>
			<Trans>Deny</Trans>
		</Button>,
		<Button
			key="accept_for_session"
			onClick={() => onDecide({ type: "accept_for_session" })}
			size="sm"
			variant="outline"
		>
			<Trans>Allow for session</Trans>
		</Button>,
		<Button key="accept" onClick={() => onDecide({ type: "accept" })} size="sm">
			<Trans>Allow</Trans>
		</Button>,
	];
	return (
		<div
			className={cn(
				"flex gap-2",
				oneRow ? "items-center justify-end" : "flex-col",
			)}
			ref={rowRef}
		>
			{oneRow ? buttons : [...buttons].reverse()}
		</div>
	);
}
