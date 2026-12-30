import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MDXRemote } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import {
	localeUrl,
	localizedAlternates,
	pageOpenGraph,
} from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import {
	ArticleJsonLd,
	BreadcrumbJsonLd,
	FAQPageJsonLd,
} from "@/components/JsonLd";
import {
	extractToc,
	getAllSlugs,
	getBlogPost,
	getRelatedPosts,
} from "@/lib/blog";
import { extractComparisonFaqItems } from "@/lib/compare-utils";
import { mdxComponents } from "../components/mdx-components";
import { BlogPostLayout } from "./components/BlogPostLayout";
import { faqAnswerText } from "./utils/faqSocialLinks";

interface PageProps {
	params: Promise<{ slug: string }>;
}

export default async function BlogPostPage({ params }: PageProps) {
	const lang = await initServerI18n();

	const { slug } = await params;
	const post = getBlogPost(slug);

	if (!post) {
		notFound();
	}

	const toc = extractToc(post.content);
	const relatedPosts = getRelatedPosts({
		slug,
		relatedSlugs: post.relatedSlugs,
	});
	const faqItems =
		post.faq?.map((item) => ({
			...item,
			answer: faqAnswerText(item.answer),
		})) ?? extractComparisonFaqItems(post.content);
	const { author } = post;

	const url = localeUrl(lang, `/blog/${slug}`);

	const sameAs: string[] = [];
	if (author.twitter) {
		sameAs.push(`https://x.com/${author.twitter}`);
	}
	if (author.github) {
		sameAs.push(`https://github.com/${author.github}`);
	}
	if (author.linkedin) {
		sameAs.push(`https://linkedin.com/in/${author.linkedin}`);
	}

	return (
		<main className="paper">
			<ArticleJsonLd
				title={post.title}
				description={post.description}
				author={{
					name: author.name,
					url: author.twitter ? `https://x.com/${author.twitter}` : undefined,
					sameAs: sameAs.length > 0 ? sameAs : undefined,
				}}
				publishedTime={new Date(post.date).toISOString()}
				modifiedTime={post.lastUpdated}
				url={url}
				image={post.image}
			/>
			<BreadcrumbJsonLd
				items={[
					{ name: "Home", url: COMPANY.MARKETING_URL },
					{ name: "Blog", url: `${COMPANY.MARKETING_URL}/blog` },
					{ name: post.title, url },
				]}
			/>
			{faqItems.length > 0 && <FAQPageJsonLd items={faqItems} />}
			<BlogPostLayout post={post} toc={toc} relatedPosts={relatedPosts}>
				<MDXRemote
					source={post.content}
					components={mdxComponents}
					options={{ mdxOptions: { remarkPlugins: [remarkGfm] } }}
				/>
			</BlogPostLayout>
		</main>
	);
}

export function generateStaticParams() {
	return getAllSlugs()
		.slice(0, 1)
		.map((slug) => ({ slug }));
}

export async function generateMetadata({
	params,
}: PageProps): Promise<Metadata> {
	const lang = await initServerI18n();
	const { slug } = await params;
	const post = getBlogPost(slug);

	if (!post) {
		return {};
	}

	const url = `${COMPANY.MARKETING_URL}/blog/${slug}`;

	return {
		title: post.title,
		description: post.description,
		...(post.keywords &&
			post.keywords.length > 0 && { keywords: post.keywords }),
		alternates: localizedAlternates(lang, `/blog/${slug}`),
		openGraph: pageOpenGraph({
			title: post.title,
			description: post.description,
			type: "article",
			url,
			siteName: BRAND.NAME,
			publishedTime: post.date,
			modifiedTime: post.lastUpdated ?? post.date,
			authors: [post.author.name],
			...(post.image && { images: [post.image] }),
		}),
		twitter: {
			card: "summary_large_image",
			title: post.title,
			description: post.description,
			...(post.image && { images: [post.image] }),
		},
	};
}
