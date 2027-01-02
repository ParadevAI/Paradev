import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { Newsreader } from "next/font/google";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { BuilderLogos } from "./components/BuilderLogos";
import { EvidenceSection } from "./components/EvidenceSection";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { HeroSection } from "./components/HeroSection";
import { SecuritySection } from "./components/SecuritySection";
import { WebMcpTools } from "./components/WebMcpTools";
import styles from "./page.module.css";

const editorial = Newsreader({
	variable: "--font-editorial",
	subsets: ["latin"],
	style: ["normal", "italic"],
	axes: ["opsz"],
	display: "swap",
});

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
		<main className={`${styles.home} ${editorial.variable}`}>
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
			<BuilderLogos />
			<EvidenceSection />
			<SecuritySection />
			<FAQSection />
		</main>
	);
}
