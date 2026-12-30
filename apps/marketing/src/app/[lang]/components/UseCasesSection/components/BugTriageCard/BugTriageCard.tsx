import { Trans } from "@lingui/react/macro";
import { FaGithub, FaSlack } from "react-icons/fa";
import { ChatMessage } from "../../../ChatMessage";
import { FeatureCard } from "../../../FeatureCard";
import { MergeChip } from "../../../MergeChip";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

export function BugTriageCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Bug triage and fixes</Trans>}
			description={
				<Trans>
					A bug lands in Slack. Paradev reproduces it, fixes it and replies with
					the pull request.
				</Trans>
			}
		>
			<Panel className="mx-5 mt-9 flex-1 border-b-0 sm:mx-9">
				<p className="flex h-10 items-center gap-2 border-b border-ink px-4 font-semibold">
					<FaSlack className="size-4" />
					#bugs
				</p>
				<div className="flex flex-col gap-4 p-4">
					<ChatMessage step={1} author="Maya" meta="9:41">
						@Paradev export does nothing on Safari 18. Can you take a look?
					</ChatMessage>
					<ChatMessage step={5} author="Paradev" meta="9:58">
						Reproduced it. Safari blocks the download when the link is made
						after a wait. I fixed that and added a test.
					</ChatMessage>
					<div
						style={playStep(8)}
						className="play-step flex items-start gap-2.5 border border-ink bg-fog p-3 sm:ml-11"
					>
						<FaGithub className="mt-0.5 size-4 shrink-0" />
						<div className="min-w-0 flex-1">
							<p className="truncate font-medium">Fix export on Safari 18</p>
							<p className="truncate font-mono text-xs text-muted-foreground">
								#486 +34 −6 checks passed
							</p>
						</div>
						<MergeChip />
					</div>
				</div>
			</Panel>
		</FeatureCard>
	);
}
