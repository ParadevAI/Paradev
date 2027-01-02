import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import { TestimonialQuote } from "@/app/[lang]/components/TestimonialQuote";

const LINK_CLASS =
	"whitespace-nowrap text-foreground text-sm underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground";

export function TrustSection() {
	return (
		<section id="security" className="scroll-mt-24 pt-20 sm:pt-28">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro title={<Trans>Open source and local by default.</Trans>}>
					<Trans>
						Your repositories stay on your own machines unless you use a cloud
						workspace. Agents still send what they read to their model provider.
					</Trans>
				</SectionIntro>
				<div className="mt-10 grid gap-x-20 gap-y-12 border-border border-t pt-8 sm:mt-12 lg:grid-cols-[minmax(0,1fr)_25rem]">
					<div>
						<TestimonialQuote quote="openSource" large />
						<LocaleLink
							href="/reviews"
							className={`${LINK_CLASS} mt-8 inline-block`}
						>
							<Trans>Paradev reviews</Trans>
						</LocaleLink>
					</div>
					<div className="space-y-8 text-pretty text-base text-muted-foreground leading-relaxed">
						<p>
							<Trans>Paradev is MIT licensed. Read the code or fork it.</Trans>{" "}
							<a
								href={COMPANY.GITHUB_URL}
								target="_blank"
								rel="noopener noreferrer"
								className={LINK_CLASS}
							>
								<Trans>View on GitHub</Trans>
							</a>
						</p>
						<p>
							<Trans>
								An independent auditor completed our SOC 2 Type II audit.
							</Trans>{" "}
							<a
								href={COMPANY.TRUST_URL}
								target="_blank"
								rel="noopener noreferrer"
								className={LINK_CLASS}
							>
								<Trans>Request the report</Trans>
							</a>
						</p>
					</div>
				</div>
			</div>
		</section>
	);
}
