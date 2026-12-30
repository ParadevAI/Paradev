import { Trans } from "@lingui/react/macro";
import { PhoneShowcase } from "../PhoneShowcase";
import { StoreBadges } from "../StoreBadges";

export function MobileSection() {
	return (
		<section
			id="mobile"
			aria-labelledby="mobile-heading"
			className="mx-auto w-full max-w-7xl scroll-mt-16 px-5 sm:px-8"
		>
			<div className="grid items-center gap-9 overflow-hidden rounded-2xl bg-[#e4eee5] px-6 pt-12 text-ink sm:px-12 lg:grid-cols-2 lg:pt-0">
				<div className="lg:py-16">
					<h2 id="mobile-heading" className="display-heading">
						<Trans>Start work from anywhere</Trans>
					</h2>
					<p className="mt-4 max-w-sm text-pretty leading-relaxed text-ink/70">
						<Trans>
							Agents keep working in the cloud. Open the workspace again from
							your desktop or phone.
						</Trans>
					</p>
					<div className="paper mt-7">
						<StoreBadges source="mobile_section" />
					</div>
				</div>
				<div className="dark relative mx-auto -mb-[26%] w-full max-w-[26rem] text-foreground lg:mt-16">
					<PhoneShowcase />
				</div>
			</div>
		</section>
	);
}
