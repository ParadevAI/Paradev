import { Trans } from "@lingui/react/macro";
import { Coffee, LampDesk, Notebook } from "lucide-react";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const PRODUCTS = [
	{ name: "Desk lamp", price: "$48", icon: LampDesk, color: "bg-[#fbe3d2]" },
	{ name: "Notebook", price: "$12", icon: Notebook, color: "bg-[#e6efe6]" },
	{ name: "Mug", price: "$18", icon: Coffee, color: "bg-[#e5ecf2]" },
];

export function LivePreviewsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Live previews</Trans>}
			description={
				<Trans>Every workspace runs your app at its own link.</Trans>
			}
		>
			<Panel className="absolute top-10 bottom-0 right-0 left-5 min-w-[25rem] rounded-r-none rounded-bl-none sm:left-6">
				<p className="flex h-[2.625rem] items-center border-b border-border px-3.5 font-mono text-[0.8125rem] text-muted-foreground">
					autumn-shop.preview
				</p>
				<div className="p-[1.125rem]">
					<p className="mb-3.5 text-[1.5625rem] leading-normal tracking-[-0.04em]">
						New for autumn
					</p>
					<div className="flex gap-2.5">
						{PRODUCTS.map((product, index) => (
							<div
								key={product.name}
								style={playStep(2 + index)}
								className="play-step w-28 shrink-0"
							>
								<div
									className={`grid h-[6.5rem] place-items-center rounded-[9px] ${product.color}`}
								>
									<product.icon strokeWidth={1.1} className="size-10" />
								</div>
								<div className="mt-[7px] flex justify-between text-[0.8125rem]">
									<span>{product.name}</span>
									<span className="text-muted-foreground">{product.price}</span>
								</div>
							</div>
						))}
					</div>
				</div>
			</Panel>
			<Panel className="absolute top-[3.875rem] right-5 flex items-center gap-3 py-2 pr-2 pl-3.5">
				<Trans>Share</Trans>
				<span className="inline-flex h-7 items-center rounded-[7px] bg-ink px-[11px] text-[0.8125rem] text-white">
					<Trans>Copy link</Trans>
				</span>
			</Panel>
		</FeatureCard>
	);
}
