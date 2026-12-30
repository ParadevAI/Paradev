import { Trans } from "@lingui/react/macro";
import { SiLinear } from "react-icons/si";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

export function LinearCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title="Linear"
			description={
				<Trans>
					Assign an issue to Paradev. Progress and the pull request show up on
					the issue.
				</Trans>
			}
		>
			<Panel className="mx-5 mt-9 flex-1 border-b-0 sm:mx-9">
				<div className="border-b border-ink p-4">
					<p className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
						<SiLinear className="size-4 text-ink" />
						MOB-218
					</p>
					<p className="mt-2 text-lg font-semibold tracking-[-0.02em]">
						Offline mode for the trip list
					</p>
				</div>
				<CheckItem step={2} meta="2:30">
					Plan written
				</CheckItem>
				<CheckItem step={5} meta="2:44">
					Trips saved on the phone
				</CheckItem>
				<CheckItem step={8} meta="now" pending>
					Syncing changes back
				</CheckItem>
			</Panel>
		</FeatureCard>
	);
}
