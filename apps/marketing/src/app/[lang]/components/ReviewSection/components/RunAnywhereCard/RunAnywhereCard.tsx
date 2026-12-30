import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { FeatureCard } from "../../../FeatureCard";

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
				<Image
					src="/vision/factory/anywhere.webp"
					alt=""
					width={1533}
					height={569}
					unoptimized
					className="pointer-events-none h-auto w-full"
				/>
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
