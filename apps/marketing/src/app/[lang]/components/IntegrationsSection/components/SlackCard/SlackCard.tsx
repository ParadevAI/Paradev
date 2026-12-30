import { Trans } from "@lingui/react/macro";
import { FaSlack } from "react-icons/fa";
import { ChatMessage } from "../../../ChatMessage";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

export function SlackCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title="Slack"
			description={
				<Trans>
					Mention Paradev in any channel. It reads the thread, does the work and
					replies there.
				</Trans>
			}
		>
			<Panel className="mx-5 mt-9 flex-1 border-b-0 sm:mx-9">
				<p className="flex h-10 items-center gap-2 border-b border-ink px-4 font-semibold">
					<FaSlack className="size-4" />
					#mobile
				</p>
				<div className="flex flex-col gap-5 p-4">
					<ChatMessage step={1} author="Tom" meta="2:12">
						@Paradev the login button is hidden behind the keyboard on small
						phones.
					</ChatMessage>
					<ChatMessage step={5} author="Paradev" meta="2:26">
						Fixed on every screen with a form. Preview and pull request are
						ready.
					</ChatMessage>
				</div>
			</Panel>
		</FeatureCard>
	);
}
