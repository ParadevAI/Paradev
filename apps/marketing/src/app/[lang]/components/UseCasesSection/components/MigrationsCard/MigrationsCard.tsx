import { Trans } from "@lingui/react/macro";
import { EmberDot } from "../../../EmberDot";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const TOTAL = 64;
const MERGED = 37;
const PARTS = Array.from({ length: TOTAL }, (_, index) => ({
	id: `part-${index}`,
	step: 1 + index * 0.16,
	color:
		index < MERGED
			? "bg-ink/90"
			: index === MERGED
				? "bg-ember"
				: "bg-[#dedbd2]",
}));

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
			<Panel className="mx-5 my-auto px-5 py-[1.125rem] sm:mx-6">
				<div className="flex justify-between gap-3">
					<span>moment to date-fns</span>
					<span className="text-muted-foreground">
						{MERGED} / {TOTAL}
					</span>
				</div>
				<div className="my-4 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-1.5">
					{PARTS.map((part) => (
						<i
							key={part.id}
							style={playStep(part.step)}
							className={`play-pop aspect-square rounded-[4px] ${part.color}`}
						/>
					))}
				</div>
				<div className="flex items-center justify-between gap-3 border-t border-border pt-3.5">
					<span className="flex items-center gap-2 text-ember-ink">
						<EmberDot />
						billing/dates.ts
					</span>
					<span className="text-muted-foreground">
						<Trans>Asked you</Trans>
					</span>
				</div>
			</Panel>
		</FeatureCard>
	);
}
