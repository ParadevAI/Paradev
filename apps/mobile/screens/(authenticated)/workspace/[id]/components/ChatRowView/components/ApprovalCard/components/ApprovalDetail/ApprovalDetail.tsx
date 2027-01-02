import { Trans } from "@lingui/react/macro";
import { approvalDetailKind } from "@superset/chat/core";
import type { ApprovalRequest } from "@superset/chat/protocol";
import { useState } from "react";
import { DetailBox } from "../DetailBox";
import { DisclosureToggle } from "../DisclosureToggle";

export function ApprovalDetail({
	detail,
}: {
	detail: ApprovalRequest["detail"];
}) {
	const [expanded, setExpanded] = useState(false);
	const kind = approvalDetailKind(detail);
	if (!detail || !kind) return null;
	return (
		<>
			<DisclosureToggle
				expanded={expanded}
				onToggle={() => setExpanded(!expanded)}
			>
				{kind === "changes" ? <Trans>Changes</Trans> : <Trans>Details</Trans>}
			</DisclosureToggle>
			{expanded ? <DetailBox detail={detail} /> : null}
		</>
	);
}
