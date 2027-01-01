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
import { AppWindowSection } from "./components/AppWindowSection";
import { AutomationsSection } from "./components/AutomationsSection";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { HeroSection } from "./components/HeroSection";
import { PlacesSection } from "./components/PlacesSection";
import { TaskStorySection } from "./components/TaskStorySection";
import { TrustSection } from "./components/TrustSection";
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
		<main className="flex flex-col bg-background [word-break:auto-phrase] [&:lang(ko)]:break-keep">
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
			<AppWindowSection />
			<TaskStorySection />
			<PlacesSection />
			<AutomationsSection />
			<AgentsSection />
			<TrustSection />
			<FAQSection />
		</main>
	);
}
