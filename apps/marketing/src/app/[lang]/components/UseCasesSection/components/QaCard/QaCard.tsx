import { Trans } from "@lingui/react/macro";
import { Lamp, Notebook } from "lucide-react";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

const CART = [
	{ name: "Desk lamp", price: "$48", icon: Lamp },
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
			<div className="mt-8 flex flex-1 items-start gap-[1.125rem] px-5 sm:px-6">
				<Panel className="relative min-w-0 flex-1 self-stretch rounded-b-none">
					<div className="flex h-10 items-center gap-1.5 border-b border-border px-3.5">
						<i className="size-[9px] rounded-full bg-border" />
						<i className="size-[9px] rounded-full bg-border" />
						<span className="ml-2.5 truncate font-mono text-[0.8125rem] text-muted-foreground">
							shop.preview/checkout
						</span>
					</div>
					<div className="px-[1.375rem] py-5">
						<p className="mb-2.5 text-2xl tracking-[-0.035em]">Checkout</p>
						{CART.map((item) => (
							<div key={item.name} className="flex items-center gap-3 py-2">
								<span className="grid size-[2.125rem] place-items-center rounded-lg bg-muted">
									<item.icon strokeWidth={1.5} className="size-[1.0625rem]" />
								</span>
								<span className="flex-1">{item.name}</span>
								<span className="text-muted-foreground">{item.price}</span>
							</div>
						))}
						<div className="mt-2.5 flex justify-between border-t border-border pt-2.5">
							<span>Total</span>
							<span>$60</span>
						</div>
						<div className="relative mt-4 grid h-[2.625rem] place-items-center rounded-[10px] bg-ink text-white">
							Pay $60
							<svg
								aria-hidden="true"
								viewBox="0 0 26 30"
								className="play-cursor absolute top-4 left-[72%] h-[30px] w-[26px]"
							>
								<path
									d="M3 2l19 11-8.4 2.2L9 23z"
									strokeWidth="2"
									strokeLinejoin="round"
									className="fill-ember stroke-white"
								/>
							</svg>
						</div>
					</div>
				</Panel>
				<Panel className="mt-10 hidden w-[14.625rem] shrink-0 overflow-hidden sm:block lg:max-xl:hidden">
					<div className="px-4 pt-3 pb-2.5">
						<CheckItem step={2}>Opens the cart</CheckItem>
						<CheckItem step={4}>Adds a code</CheckItem>
						<CheckItem step={6}>Keeps the address</CheckItem>
						<CheckItem step={8} pending>
							Pays by card
						</CheckItem>
					</div>
					<div className="flex items-center justify-between bg-ink px-4 py-[11px] text-[0.8125rem] text-white">
						<span className="flex items-center gap-2">
							<i className="size-2 rounded-full bg-ember" />
							<Trans>Recording</Trans>
						</span>
						<span className="font-mono">0:42</span>
					</div>
				</Panel>
			</div>
		</FeatureCard>
	);
}
