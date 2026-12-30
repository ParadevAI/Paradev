import { Trans } from "@lingui/react/macro";
import { ChatMessage } from "../../../ChatMessage";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

export function MultiplayerCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Multiplayer</Trans>}
			description={
				<Trans>
					Your whole team works in the same thread. Anyone can jump in and
					steer.
				</Trans>
			}
		>
			<Panel className="mx-5 mt-7 flex flex-1 flex-col border-b-0 sm:mx-[1.625rem]">
				<div className="flex flex-1 flex-col gap-3 p-3.5">
					<ChatMessage step={1} author="Maya" meta="from Slack">
						Sign-up wipes the form when the email is taken.
					</ChatMessage>
					<ChatMessage step={4} author="Paradev">
						Found it. Fixing the reset now.
					</ChatMessage>
					<ChatMessage step={8} author="Tom" meta="from GitHub">
						Can it show the error next to the field too?
					</ChatMessage>
					<ChatMessage step={11} author="Paradev">
						Yes. Added it to #484.
					</ChatMessage>
				</div>
				<p className="flex items-center gap-1.5 border-t border-ink px-3.5 py-2.5 text-[0.8125rem] text-muted-foreground">
					Ana is typing
					<i className="h-3.5 w-px bg-ink motion-safe:animate-blink" />
				</p>
			</Panel>
		</FeatureCard>
	);
}
