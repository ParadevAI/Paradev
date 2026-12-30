import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { LoopingArt } from "../../../LoopingArt";

export function RunAnywhereCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Run anywhere</Trans>}
			description={
				<Trans>
					Your laptop, our cloud or your own server. Move a thread between them
					at any time.
				</Trans>
			}
		>
			<LoopingArt
				name="anywhere"
				width={1464}
				height={632}
				className="mx-auto mt-auto w-full max-w-[42rem]"
			/>
			<div className="mx-auto mt-3 mb-auto grid w-full max-w-[42rem] grid-cols-[39%_24%_37%] text-center text-sm">
				<span>
					<Trans>Laptop</Trans>
				</span>
				<span>
					<Trans>Cloud</Trans>
				</span>
				<span>
					<Trans>Server</Trans>
				</span>
			</div>
		</FeatureCard>
	);
}
