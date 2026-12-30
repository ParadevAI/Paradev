import { Trans } from "@lingui/react/macro";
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
					Mention Paradev in any channel. It reads the thread and does the work.
				</Trans>
			}
		>
			<Panel className="mx-5 my-auto flex flex-col gap-4 p-[1.125rem] max-lg:my-6 sm:mx-6">
				<ChatMessage step={1} author="Tom" meta="2:12" tone="sky">
					@Paradev the login button hides behind the keyboard.
				</ChatMessage>
				<ChatMessage step={5} author="Paradev" meta="2:29">
					Fixed on every screen with a form.
				</ChatMessage>
			</Panel>
		</FeatureCard>
	);
}
