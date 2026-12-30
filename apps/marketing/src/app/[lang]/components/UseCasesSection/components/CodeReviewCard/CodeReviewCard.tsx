import { Trans } from "@lingui/react/macro";
import { type DiffLine, DiffLines } from "../../../DiffLines";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const REFUND_DIFF: DiffLine[] = [
	{ number: 41, text: "export async function refund(order) {" },
	{ number: 42, text: "  const charge = await getCharge(order)" },
	{
		number: 43,
		text: "  await stripe.refunds.create({ charge })",
		change: "add",
	},
	{ number: 44, text: "  await markRefunded(order)", change: "add" },
];

export function CodeReviewCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Code review</Trans>}
			description={
				<Trans>
					A review agent reads every pull request in a real checkout and
					comments on the exact line.
				</Trans>
			}
		>
			<Panel className="mt-9 ml-5 flex-1 border-r-0 border-b-0 sm:ml-9">
				<div className="flex h-10 items-center gap-2.5 border-b border-ink px-4">
					<span className="font-semibold">refund.ts</span>
					<span className="text-xs text-muted-foreground">src/billing</span>
					<span className="ml-2 text-xs">+2</span>
				</div>
				<div className="pt-2.5">
					<DiffLines step={1} lines={REFUND_DIFF} />
				</div>
				<div
					style={playStep(6)}
					className="play-step mt-4 mr-5 ml-4 border border-l-[5px] border-ink bg-card p-3.5 sm:mr-10 sm:ml-14"
				>
					<div className="mb-1.5 flex items-center justify-between gap-3 text-[0.8125rem] font-medium">
						<Trans>Review agent</Trans>
						<span className="bg-ink px-2.5 py-0.5 text-xs text-white">
							<Trans>High</Trans>
						</span>
					</div>
					<p>
						This can refund twice. A retry after a timeout calls Stripe again
						without an idempotency key.
					</p>
				</div>
			</Panel>
		</FeatureCard>
	);
}
