import { Trans } from "@lingui/react/macro";
import { GitPullRequest, Hash } from "lucide-react";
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
					A bug lands in Slack. The fix comes back in the same thread.
				</Trans>
			}
		>
			<Panel className="mx-5 mt-8 mb-6 flex flex-col gap-4 px-5 py-[1.125rem] sm:mx-6">
				<p className="flex items-center gap-2 text-muted-foreground">
					<Hash strokeWidth={1.5} className="size-[0.9375rem]" />
					bugs
				</p>
				<ChatMessage step={1} author="Maya" meta="9:41" tone="stone">
					Export does nothing on Safari 18. Can you take a look?
				</ChatMessage>
				<ChatMessage step={5} author="Paradev" meta="9:58">
					Reproduced it. Safari blocks the download when the link is made after
					a wait. Fixed, with a test.
				</ChatMessage>
				<div
					style={playStep(8)}
					className="play-step flex items-center gap-2.5 rounded-[10px] border border-border py-[11px] pr-[11px] pl-3.5 sm:ml-10"
				>
					<GitPullRequest
						strokeWidth={1.5}
						className="size-[0.9375rem] shrink-0 text-leaf"
					/>
					<div className="min-w-0 flex-1">
						<p className="truncate">Fix export on Safari 18</p>
						<p className="text-[0.8125rem] text-muted-foreground">
							#486 · checks passed
						</p>
					</div>
					<MergeChip />
				</div>
			</Panel>
		</FeatureCard>
	);
}
