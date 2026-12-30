import { Trans } from "@lingui/react/macro";
import { LampDesk, MousePointer2, Notebook } from "lucide-react";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

const CART = [
	{ name: "Desk lamp", price: "$48", icon: LampDesk },
	{ name: "Notebook", price: "$12", icon: Notebook },
];

export function QaCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>QA and testing</Trans>}
			description={
				<Trans>
					Agents click through every change in a real browser and attach the
					video.
				</Trans>
			}
		>
			<div className="flex flex-1 items-start gap-3 px-5 pt-9">
				<Panel className="min-w-0 flex-1 self-stretch border-b-0">
					<div className="flex h-9 items-center gap-1.5 border-b border-ink px-3.5">
						<i className="size-2 border border-ink" />
						<i className="size-2 border border-ink" />
						<span className="ml-2 font-mono text-xs">checkout</span>
					</div>
					<div className="px-5 py-4">
						<p className="mb-2 text-xl font-semibold tracking-[-0.03em]">
							Checkout
						</p>
						{CART.map((item) => (
							<div key={item.name} className="flex items-center gap-3 py-1.5">
								<span className="grid size-8 place-items-center border border-ink bg-fog">
									<item.icon strokeWidth={1.5} className="size-4" />
								</span>
								<span className="flex-1">{item.name}</span>
								<span>{item.price}</span>
							</div>
						))}
						<div className="mt-2 flex justify-between border-t border-ink pt-2.5">
							<span>Total</span>
							<span className="font-semibold">$60</span>
						</div>
						<div className="relative mt-3.5 grid h-10 place-items-center bg-ink text-white">
							Pay $60
							<MousePointer2
								strokeWidth={1.5}
								className="play-cursor absolute top-3 left-[64%] size-6 fill-ink"
							/>
						</div>
					</div>
				</Panel>
				<Panel className="mt-14 hidden w-[11.5rem] shrink-0 sm:block">
					<CheckItem step={2}>Opens the cart</CheckItem>
					<CheckItem step={4}>Adds a code</CheckItem>
					<CheckItem step={6}>Keeps the address</CheckItem>
					<CheckItem step={8} pending>
						Pays by card
					</CheckItem>
					<div className="flex h-10 items-center gap-2.5 bg-ink px-4 font-mono text-xs text-white">
						<i className="size-2 rounded-full bg-ember motion-safe:animate-blink" />
						<Trans>Recording</Trans> 0:42
					</div>
				</Panel>
			</div>
		</FeatureCard>
	);
}
