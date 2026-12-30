import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { LoopingArt } from "../../../LoopingArt";

export function RunAnywhereCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Run anywhere</Trans>}
			description={
				<Trans>
					Your laptop, our cloud or your own server. Move a thread between them
					at any time.
				</Trans>
			}
		>
			<div className="mx-auto mt-auto w-full max-w-[48rem] px-5 pt-4 pb-6 lg:-mt-6">
				<LoopingArt name="anywhere" width={1532} height={570} />
				<div className="mt-4 grid grid-cols-3 text-center text-sm">
					<span className="-translate-x-1/4">
						<Trans>Laptop</Trans>
					</span>
					<span>
						<Trans>Cloud</Trans>
					</span>
					<span className="translate-x-1/4">
						<Trans>Server</Trans>
					</span>
				</div>
			</div>
		</FeatureCard>
	);
}
