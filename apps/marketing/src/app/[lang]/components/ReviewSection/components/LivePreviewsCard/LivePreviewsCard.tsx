import { Trans } from "@lingui/react/macro";
import { Coffee, LampDesk, Notebook } from "lucide-react";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const PRODUCTS = [
	{ name: "Desk lamp", price: "$48", icon: LampDesk },
	{ name: "Notebook", price: "$12", icon: Notebook },
	{ name: "Mug", price: "$18", icon: Coffee },
];

export function LivePreviewsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Live previews</Trans>}
			description={
				<Trans>
					Every workspace runs your app at its own link. Open it, click through
					it, share it.
				</Trans>
			}
		>
			<Panel className="relative mx-5 mt-7 min-w-[30rem] flex-1 border-b-0 sm:mx-[1.625rem]">
				<div className="flex h-9 items-center gap-1.5 border-b border-ink px-3">
					<i className="size-2 border border-ink" />
					<i className="size-2 border border-ink" />
					<span className="ml-2 w-56 bg-fog px-2 py-0.5 font-mono text-xs">
						autumn-shop.preview
					</span>
				</div>
				<div className="p-4">
					<p className="text-[0.8125rem] font-semibold">Corner Supply</p>
					<p className="mt-2 mb-4 text-[1.75rem] leading-tight font-semibold tracking-[-0.03em]">
						New for autumn
					</p>
					<div className="flex gap-2.5">
						{PRODUCTS.map((product, index) => (
							<div
								key={product.name}
								style={playStep(2 + index)}
								className="play-step flex-1"
							>
								<div className="grid h-[7rem] place-items-center border border-ink bg-fog">
									<product.icon strokeWidth={1.25} className="size-12" />
								</div>
								<p className="mt-1.5 flex justify-between text-[0.8125rem]">
									{product.name}
									<span>{product.price}</span>
								</p>
							</div>
						))}
					</div>
				</div>
				<div
					style={playStep(6)}
					className="play-step absolute top-11 right-4 hidden border border-ink bg-card p-3 sm:block"
				>
					<p className="mb-2 text-[0.8125rem] font-semibold">
						<Trans>Share this preview</Trans>
					</p>
					<p className="flex items-center gap-4 text-xs text-muted-foreground">
						<Trans>Anyone on the team</Trans>
						<span className="bg-ink px-2.5 py-1.5 text-white">
							<Trans>Copy link</Trans>
						</span>
					</p>
				</div>
			</Panel>
		</FeatureCard>
	);
}
