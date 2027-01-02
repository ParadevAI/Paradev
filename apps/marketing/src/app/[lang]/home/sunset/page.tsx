import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { AppWindowSection } from "@/app/[lang]/components/AppWindowSection";
import { FAQ_ITEMS, FAQSection } from "@/app/[lang]/components/FAQSection";
import { HeroSection } from "@/app/[lang]/components/HeroSection";
import { TaskStorySection } from "@/app/[lang]/components/TaskStorySection";
import { TrustSection } from "@/app/[lang]/components/TrustSection";
import { WebMcpTools } from "@/app/[lang]/components/WebMcpTools";
import { WorkflowCards } from "@/app/[lang]/components/WorkflowCards";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";

export const metadata: Metadata = {
	robots: { index: false, follow: false },
};

export default async function SunsetHome() {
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
			<HeroSection sunset />
			<AppWindowSection sunset />
			<TaskStorySection />
			<WorkflowCards />
			<TrustSection />
			<FAQSection />
		</main>
	);
}
