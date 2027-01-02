import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	FAQPageJsonLd,
	HomeWebPageJsonLd,
	ServiceJsonLd,
} from "@/components/JsonLd";
import { FAQ_ITEMS } from "./components/FAQSection";
import { TerminalHome } from "./components/TerminalHome";
import { WebMcpTools } from "./components/WebMcpTools";

// The homepage is set in this font, so it loads early here. The metrics of
// next/font's fallback are for proportional text and would shift the layout.
const geistMono = Geist_Mono({
	subsets: ["latin"],
	variable: "--font-geist-mono",
	display: "swap",
	adjustFontFallback: false,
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
		<main className={`tty ${geistMono.variable} bg-background text-foreground`}>
			<FAQPageJsonLd
				items={FAQ_ITEMS.map((item) => ({
					question: i18n._(item.question),
					answer: i18n._(item.answer),
				}))}
			/>
			<HomeWebPageJsonLd />
			<ServiceJsonLd />
			<WebMcpTools />
			<TerminalHome />
		</main>
	);
}
