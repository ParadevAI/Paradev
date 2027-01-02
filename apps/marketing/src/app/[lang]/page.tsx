import { Trans } from "@lingui/react/macro";
import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import Image from "next/image";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { CLIENT_LOGOS } from "@/lib/client-logos";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { FeaturesSection } from "./components/FeaturesSection";
import { HeroSection } from "./components/HeroSection";
import { SecuritySection } from "./components/SecuritySection";
import { WebMcpTools } from "./components/WebMcpTools";
import styles from "./page.module.css";

const logos = CLIENT_LOGOS.filter(({ name }) =>
	["wix", "mistral", "microsoft", "ramp", "adobe", "nvidia"].includes(name),
);

export async function generateMetadata(): Promise<Metadata> {
	const lang = await initServerI18n();
	return {
		alternates: localizedAlternates(lang, "/"),
	};
}

export default async function Home() {
	const locale = await initServerI18n();
	const i18n = getI18nInstance(locale);

	return (
		<main className={styles.home}>
			<FAQPageJsonLd
				items={FAQ_ITEMS.map((item) => ({
					question: i18n._(item.question),
					answer: i18n._(item.answer),
				}))}
			/>
			<HomeWebPageJsonLd />
			<ServiceJsonLd />
			<WebMcpTools />
			<HeroSection />
			<section className="mx-auto max-w-6xl px-6 py-14 sm:py-20">
				<h2 className="text-center text-sm text-muted-foreground">
					<Trans>Trusted by builders from</Trans>
				</h2>
				<div className="mt-6 grid grid-cols-3 items-center justify-items-center gap-7 opacity-70 md:grid-cols-6">
					{logos.map((client) => (
						<div
							key={client.name}
							className="relative w-full"
							style={{ height: client.height }}
						>
							<Image
								src={client.logo}
								alt={client.label}
								fill
								className="object-contain brightness-0"
								unoptimized
							/>
						</div>
					))}
				</div>
			</section>
			<FeaturesSection />
			<div className={styles.details}>
				<SecuritySection />
				<FAQSection />
			</div>
		</main>
	);
}
