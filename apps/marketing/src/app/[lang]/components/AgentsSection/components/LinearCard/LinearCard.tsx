import { Trans } from "@lingui/react/macro";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

export function LinearCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title="Linear"
			description={
				<Trans>Assign an issue. Progress shows up right on it.</Trans>
			}
		>
			<Panel className="mx-5 my-auto px-5 py-[1.125rem] max-lg:my-6 sm:mx-6">
				<p className="text-[0.8125rem] text-muted-foreground">MOB-218</p>
				<p className="mt-0.5 mb-2 text-base tracking-[-0.015em]">
					Offline mode for the trip list
				</p>
				<CheckItem step={2}>Plan written</CheckItem>
				<CheckItem step={5}>Trips saved on the phone</CheckItem>
				<CheckItem step={8} pending>
					Syncing changes back
				</CheckItem>
			</Panel>
		</FeatureCard>
	);
}
