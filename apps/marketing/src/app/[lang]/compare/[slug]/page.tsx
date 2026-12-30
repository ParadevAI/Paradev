import { msg } from "@lingui/core/macro";
import { getI18nInstance } from "@superset/i18n/server";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import {
	getMdxComponents,
	mdxComponents,
} from "@/app/[lang]/blog/components/mdx-components";
import {
	hasLocalizedContent,
	localeUrl,
	localizedAlternates,
	pageOpenGraph,
} from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	BreadcrumbJsonLd,
	ComparisonJsonLd,
	FAQPageJsonLd,
	ItemListJsonLd,
} from "@/components/JsonLd";
import { extractCompareToc, getComparisonPages } from "@/lib/compare";
import { getPricedComparisonPage } from "@/lib/compare-prices";
import { getRelatedComparisonPages } from "@/lib/compare-related";
import {
	compareSearchDescription,
	compareSearchTitle,
	extractComparisonFaqItems,
	extractRoundupItems,
	getComparisonPageTypeLabel,
	splitComparisonFaq,
} from "@/lib/compare-utils";
import { slugify } from "@/lib/content-utils";
import { LEGACY_PAGE_REDIRECTS } from "@/lib/legacy-redirects";
import { CompareLayout } from "./components/CompareLayout";

const mdxOptions = { mdxOptions: { remarkPlugins: [remarkGfm] } };

interface PageProps {
	params: Promise<{ slug: string }>;
}

export default async function ComparePageRoute({ params }: PageProps) {
	const lang = await initServerI18n();

	const { slug } = await params;
	const contentLocale = hasLocalizedContent(`/compare/${slug}`, lang)
		? lang
		: "en";
	const page = await getPricedComparisonPage(slug, contentLocale);

	if (!page) {
		notFound();
	}

	const url = localeUrl(contentLocale, `/compare/${slug}`);
	const components =
		contentLocale === "en" ? mdxComponents : getMdxComponents(lang);
	const { body, faq } = splitComparisonFaq(page.content);
	const faqItems = extractComparisonFaqItems(page.content);
	const roundupItems =
		page.type === "roundup"
			? extractRoundupItems(page.content).map((item) => ({
					name: item,
					url: `${url}#${slugify(item, contentLocale)}`,
				}))
			: [];

	const related = getRelatedComparisonPages(page, getComparisonPages(), {
		redirectedPaths: new Set(Object.keys(LEGACY_PAGE_REDIRECTS)),
	}).map((relatedPage) => ({
		slug: relatedPage.slug,
		href:
			lang !== "en" && hasLocalizedContent(relatedPage.url, lang)
				? `/${lang}${relatedPage.url}`
				: relatedPage.url,
		title: relatedPage.title,
		type: relatedPage.type,
	}));

	const introPath = "/compare/what-is-paradev";
	const introHref =
		slug === "what-is-paradev"
			? null
			: lang !== "en" && hasLocalizedContent(introPath, lang)
				? `/${lang}${introPath}`
				: introPath;

	return (
		<main className="paper">
			{roundupItems.length > 1 && (
				<ItemListJsonLd name={page.title} items={roundupItems} />
			)}
			<ComparisonJsonLd
				title={page.title}
				description={page.description}
				publishedTime={new Date(page.date).toISOString()}
				modifiedTime={
					page.lastUpdated
						? new Date(page.lastUpdated).toISOString()
						: undefined
				}
				url={url}
				image={page.image}
				keywords={page.keywords}
				articleSection={getComparisonPageTypeLabel(page.type)}
			/>
			<BreadcrumbJsonLd
				items={[
					{ name: "Home", url: COMPANY.MARKETING_URL },
					{ name: "Compare", url: `${COMPANY.MARKETING_URL}/compare` },
					{ name: page.title, url },
				]}
			/>
			{faqItems.length > 0 && <FAQPageJsonLd items={faqItems} />}
			<CompareLayout
				page={page}
				toc={extractCompareToc(page.content, contentLocale)}
				related={related}
				introHref={introHref}
				faq={
					faq && (
						<MDXRemote
							source={faq}
							components={components}
							options={mdxOptions}
						/>
					)
				}
			>
				<MDXRemote source={body} components={components} options={mdxOptions} />
			</CompareLayout>
		</main>
	);
}

export function generateStaticParams() {
	return getComparisonPages()
		.slice(0, 1)
		.map((page) => ({ slug: page.slug }));
}

export async function generateMetadata({
	params,
}: PageProps): Promise<Metadata> {
	const lang = await initServerI18n();
	const { slug } = await params;
	const contentLocale = hasLocalizedContent(`/compare/${slug}`, lang)
		? lang
		: "en";
	const page = await getPricedComparisonPage(slug, contentLocale);

	if (!page) {
		return {};
	}

	const url = localeUrl(lang, `/compare/${slug}`);
	const productName = BRAND.NAME;
	const formerName = BRAND.FORMER_NAME;
	const translatedIntroName =
		contentLocale === "en"
			? undefined
			: getI18nInstance(lang)._(
					msg({ message: `${productName} (formerly ${formerName})` }),
				);

	return {
		title: {
			absolute: compareSearchTitle(
				page.title,
				translatedIntroName ? [translatedIntroName] : undefined,
			),
		},
		description: compareSearchDescription(
			page.description,
			translatedIntroName,
		),
		...(page.keywords.length > 0 && { keywords: page.keywords }),
		alternates: localizedAlternates(lang, `/compare/${slug}`),
		openGraph: pageOpenGraph({
			title: page.title,
			description: page.description,
			type: "article",
			url,
			siteName: BRAND.NAME,
			publishedTime: page.date,
			modifiedTime: page.lastUpdated ?? page.date,
			...(page.image && { images: [page.image] }),
		}),
		twitter: {
			card: "summary_large_image",
			title: page.title,
			description: page.description,
			...(page.image && { images: [page.image] }),
		},
	};
}
