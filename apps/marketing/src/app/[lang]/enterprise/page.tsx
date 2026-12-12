import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { getI18nInstance } from "@superset/i18n/server";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
import { Soc2Badge } from "@/app/[lang]/components/Soc2Badge";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import { FAQPageJsonLd } from "@/components/JsonLd";
import { EnterpriseContactForm } from "./components/EnterpriseContactForm";
import { EnterpriseFAQ } from "./components/EnterpriseFAQ";
import { ENTERPRISE_FAQ_ITEMS } from "./components/EnterpriseFAQ/constants";

export async function generateMetadata(): Promise<Metadata> {
	const lang = await initServerI18n();
	const i18n = getI18nInstance(lang);
	return {
		title: i18n._(
			msg({
				message: "Enterprise",
			}),
		),
		description: i18n._({
			...msg({
				message:
					"Bring {companyName} to your team, with a SOC 2 Type II report and a DPA. Get in touch to learn about enterprise plans, pricing, and deployment options.",
			}),
			values: { companyName: BRAND.NAME },
		}),
		alternates: localizedAlternates(lang, "/enterprise"),
	};
}

export default async function EnterprisePage() {
	const locale = await initServerI18n();
	const i18n = getI18nInstance(locale);

	const { t } = useLingui();

	return (
		<main className="paper relative min-h-screen">
			<FAQPageJsonLd
				items={ENTERPRISE_FAQ_ITEMS.map((item) => ({
					question: i18n._(item.question),
					answer: i18n._(item.answer),
				}))}
			/>
			<div className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:py-20">
				<header className="lg:pt-8">
					<span className="text-sm font-medium text-brand">
						<Trans>Enterprise</Trans>
					</span>
					<h1 className="display-heading mt-4">
						<Trans>Paradev for your team</Trans>
					</h1>
					<p className="mt-5 max-w-md text-pretty text-base text-muted-foreground leading-relaxed sm:text-lg">
						<Trans>
							Interested in bringing Paradev to your organization? Reach out and
							we&apos;ll work with you to find the right setup for your team.
						</Trans>
					</p>
					<a
						href={COMPANY.TRUST_URL}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={t({
							message: "SOC 2 Type II compliant. Request our report.",
						})}
						className="mt-9 hidden w-fit text-muted-foreground transition-colors hover:text-foreground lg:block"
					>
						<Soc2Badge size={104} />
					</a>
				</header>
				<div className="rounded-2xl bg-card p-5 shadow-xs ring-1 ring-foreground/10 sm:p-8">
					<EnterpriseContactForm />
				</div>
			</div>

			<div className="relative border-t border-border">
				<div className="max-w-3xl mx-auto px-6 py-12 md:py-16">
					<EnterpriseFAQ />
				</div>
			</div>
		</main>
	);
}
