import { msg } from "@lingui/core/macro";
import { getI18nInstance } from "@superset/i18n/server";
import { BRAND } from "@superset/shared/brand";
import { SOCIAL } from "@superset/shared/constants";
import type { Metadata, ResolvingMetadata } from "next";
import {
	localeUrl,
	localizedAlternates,
	pageOpenGraph,
} from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { BuilderLogos } from "./components/BuilderLogos";
import { FAQ_ITEMS, FAQSection } from "./components/FAQSection";
import { FeaturesSection } from "./components/FeaturesSection";
import { HeroSection } from "./components/HeroSection";
import { SecuritySection } from "./components/SecuritySection";
import { WebMcpTools } from "./components/WebMcpTools";

const headline = msg({ message: "Running coding agents in parallel" });

export async function generateMetadata(
	_props: { params: Promise<{ lang: string }> },
	parent: ResolvingMetadata,
): Promise<Metadata> {
	const lang = await initServerI18n();
	const title = `${BRAND.INTRO_NAME} | ${getI18nInstance(lang)._(headline)}`;
	const description = (await parent).description ?? undefined;
	return {
		title: { absolute: title },
		openGraph: pageOpenGraph({
			title,
			description,
			locale: lang,
			url: localeUrl(lang, "/"),
		}),
		twitter: {
			card: "summary_large_image",
			creator: SOCIAL.X.handle,
			title,
			description,
			images: ["/og-image.png"],
		},
		alternates: localizedAlternates(lang, "/"),
	};
}

export default async function Home() {
	const locale = await initServerI18n();
	const i18n = getI18nInstance(locale);

	return (
		<main className="flex flex-col bg-background">
			<FAQPageJsonLd
				items={FAQ_ITEMS.map((item) => ({
					question: i18n._(item.question),
					answer: i18n._(item.answer),
				}))}
			/>
			<HomeWebPageJsonLd headline={i18n._(headline)} />
			<ServiceJsonLd />
			<WebMcpTools />
			<HeroSection />
			<BuilderLogos />
			<FeaturesSection />
			<SecuritySection />
			<div className="border-t border-border">
				<FAQSection />
			</div>
		</main>
	);
}
