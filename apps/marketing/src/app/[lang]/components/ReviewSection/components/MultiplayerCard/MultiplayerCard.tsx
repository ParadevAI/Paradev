import { Trans } from "@lingui/react/macro";
import { ChatMessage } from "../../../ChatMessage";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

export function MultiplayerCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Multiplayer</Trans>}
			description={<Trans>Your whole team works in the same thread.</Trans>}
		>
			<Panel className="mx-5 mt-8 mb-6 flex flex-col gap-4 p-5 sm:mx-6">
				<ChatMessage step={1} author="Maya" meta="from Slack" tone="ember">
					Sign-up wipes the form when the email is taken.
				</ChatMessage>
				<ChatMessage step={4} author="Paradev">
					Found it. Fixing the reset now.
				</ChatMessage>
				<ChatMessage step={8} author="Tom" meta="from GitHub" tone="sky">
					Can it show the error next to the field too?
				</ChatMessage>
				<ChatMessage step={11} author="Paradev">
					Yes. Added it to #484.
				</ChatMessage>
			</Panel>
		</FeatureCard>
	);
}
