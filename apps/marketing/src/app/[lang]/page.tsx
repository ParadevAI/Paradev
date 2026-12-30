import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { AgentsSection } from "./components/AgentsSection";
import { AppSection } from "./components/AppSection";
import { DevsSection } from "./components/DevsSection";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { HeroSection } from "./components/HeroSection";
import { OpenSourceSection } from "./components/OpenSourceSection";
import { ReviewSection } from "./components/ReviewSection";
import { StatsSection } from "./components/StatsSection";
import { UseCasesSection } from "./components/UseCasesSection";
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
			<StatsSection />
			<AppSection />
			<DevsSection />
			<UseCasesSection />
			<ReviewSection />
			<AgentsSection />
			<WallOfLoveSection />
			<OpenSourceSection />
			<FAQSection />
		</main>
	);
}
