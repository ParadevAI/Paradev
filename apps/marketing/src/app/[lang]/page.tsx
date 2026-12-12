import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { BuildingBlocks } from "./components/BuildingBlocks";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { FactoryScore } from "./components/FactoryScore";
import { FeaturesSection } from "./components/FeaturesSection";
import { HeroSection } from "./components/HeroSection";
import { HowItWorksSection } from "./components/HowItWorksSection";
import { MobileSection } from "./components/MobileSection";
import { SecuritySection } from "./components/SecuritySection";
import { TrustedBySection } from "./components/TrustedBySection";
import { WallOfLoveSection } from "./components/WallOfLoveSection";
import { WebMcpTools } from "./components/WebMcpTools";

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
		<main className="paper flex flex-col bg-background">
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
			<TrustedBySection />
			<HowItWorksSection />
			<FactoryScore />
			<FeaturesSection />
			<BuildingBlocks />
			<MobileSection />
			<WallOfLoveSection />
			<SecuritySection />
			<FAQSection />
		</main>
	);
}
