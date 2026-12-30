import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { LoopingArt } from "../../../LoopingArt";
import { Panel } from "../../../Panel";

export function MigrationsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Migrations and upgrades</Trans>}
			description={
				<Trans>
					One migration becomes many small pull requests, each with its own
					agent.
				</Trans>
			}
		>
			<LoopingArt
				name="cube"
				width={1004}
				height={824}
				className="absolute top-3 left-[2%] w-[23.75rem] sm:left-[10%] 2xl:w-[26.5rem]"
			/>
			<Panel className="absolute top-5 right-5 w-40 p-3 sm:top-7 sm:right-8 sm:w-[12.375rem]">
				<p className="font-medium">moment to date-fns</p>
				<p className="text-xs text-muted-foreground">6 of 64 parts merged</p>
				<div className="mt-2 h-1.5 border border-ink">
					<div className="h-full w-[10%] bg-ink" />
				</div>
			</Panel>
		</FeatureCard>
	);
}
