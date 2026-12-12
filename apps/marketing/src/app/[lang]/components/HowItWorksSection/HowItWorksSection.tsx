import { Trans } from "@lingui/react/macro";
import { ProductDemo } from "../HeroSection/components/ProductDemo";

export function HowItWorksSection() {
	return (
		<section
			id="how-it-works"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 py-16 sm:px-8 sm:py-24"
		>
			<div className="mx-auto mb-7 max-w-2xl text-center">
				<div>
					<p className="mb-4 text-sm text-muted-foreground">
						<Trans>How it works</Trans>
					</p>
					<h2 className="display-heading">
						<Trans>From issue to pull request</Trans>
					</h2>
				</div>
				<p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-muted-foreground">
					<Trans>
						Run agents in parallel, each on its own branch. Review their work
						with built-in diffs, PR checks, and agent review, then merge without
						leaving the app.
					</Trans>
				</p>
			</div>
			<ProductDemo />
		</section>
	);
}
