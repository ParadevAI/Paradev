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
			<Panel className="mt-8 ml-5 flex-1 rounded-r-none rounded-bl-none sm:ml-6">
				<div className="flex items-center gap-2.5 border-b border-border px-[1.125rem] py-3 text-[0.8125rem]">
					<span className="font-mono">refund.ts</span>
					<span className="text-muted-foreground">src/billing</span>
					<span className="ml-auto font-mono text-leaf">+2</span>
				</div>
				<div className="py-2">
					<DiffLines step={1} lines={REFUND_DIFF} />
				</div>
				<div
					style={playStep(6)}
					className="play-step mx-[1.125rem] mt-1.5 mb-6 rounded-r-[10px] rounded-l-[3px] border border-border border-l-[3px] border-l-ember px-4 py-3.5 sm:mr-10 sm:ml-14"
				>
					<div className="mb-1.5 flex items-center justify-between gap-3">
						<Trans>Review agent</Trans>
						<span className="rounded-md bg-ember/12 px-2 py-0.5 text-xs text-ember-ink">
							<Trans>High</Trans>
						</span>
					</div>
					<p className="text-foreground/80">
						This can refund twice. A retry after a timeout calls Stripe again
						without an idempotency key.
					</p>
				</div>
			</Panel>
		</FeatureCard>
	);
}
