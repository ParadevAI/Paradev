import { Trans } from "@lingui/react/macro";
import {
	commandPreview,
	detailBesideCommand,
	titleBesideCommand,
} from "@superset/chat/core";
import type { ApprovalRequest } from "@superset/chat/protocol";
import { useState } from "react";
import { Text } from "@/components/ui/text";
import { ApprovalReason } from "../ApprovalReason";
import { CommandBox } from "../CommandBox";
import { DetailBox } from "../DetailBox";
import { DisclosureToggle } from "../DisclosureToggle";
import { FullCommand } from "../FullCommand";
import { ScrollBox } from "../ScrollBox";

export function CommandApproval({
	approval,
	command,
	unrestricted,
}: {
	approval: ApprovalRequest;
	command: string;
	unrestricted: boolean;
}) {
	const [expanded, setExpanded] = useState(false);
	const { reason } = approval;
	const { preview, canExpand, deletion } = commandPreview(command, reason);
	const title = titleBesideCommand(approval, command);
	const detail = detailBesideCommand(approval, command);

	return (
		<>
			<CommandBox command={command} preview={preview} />
			{title ? (
				<ScrollBox>
					<Text className="text-muted-foreground text-[13px]" selectable>
						{title}
					</Text>
				</ScrollBox>
			) : null}
			{reason || unrestricted ? (
				<ApprovalReason
					command
					deletion={Boolean(deletion)}
					reason={reason}
					unrestricted={unrestricted}
				/>
			) : null}
			{canExpand ? (
				<DisclosureToggle
					expanded={expanded}
					onToggle={() => setExpanded(!expanded)}
				>
					<Trans>Full command</Trans>
				</DisclosureToggle>
			) : null}
			{canExpand && expanded ? (
				<>
					<FullCommand command={command} deletion={deletion} />
					{deletion ? (
						<Text className="text-muted-foreground text-xs" selectable>
							{reason}
						</Text>
					) : null}
				</>
			) : null}
			{detail?.length ? <DetailBox detail={detail} /> : null}
		</>
	);
}
