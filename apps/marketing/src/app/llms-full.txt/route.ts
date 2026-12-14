import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import { getBlogPosts } from "@/lib/blog";
import { getPricedComparisonPages } from "@/lib/compare-prices";
import { contentMarkdown } from "@/lib/content-markdown";
import { englishText, PRODUCT_SUMMARY } from "@/lib/llms";
import { FAQ_ITEMS } from "../[lang]/components/FAQSection/constants";

export async function GET() {
	const posts = getBlogPosts();
	const comparisons = await getPricedComparisonPages();
	const baseUrl = COMPANY.MARKETING_URL;
	const docsUrl = COMPANY.DOCS_URL;

	const sections: string[] = [];

	// Header section (same as llms.txt)
	sections.push(
		[
			`# ${BRAND.INTRO_NAME}`,
			"",
			"> Run 100+ parallel coding agents on your machine",
			"",
			PRODUCT_SUMMARY,
			"",
			"## Docs",
			"",
			`- [Documentation](${docsUrl})`,
			`- [Getting Started](${docsUrl}/getting-started)`,
			`- [GitHub](${COMPANY.GITHUB_URL})`,
		].join("\n"),
	);

	// Comparison pages - full content
	if (comparisons.length > 0) {
		sections.push(
			[
				"---",
				"",
				"# Comparisons",
				"",
				...comparisons.flatMap((page) => [
					`## ${page.title}`,
					"",
					`URL: ${baseUrl}/compare/${page.slug}`,
					"",
					contentMarkdown(page.content),
					"",
				]),
			].join("\n"),
		);
	}

	// Blog posts - full content
	if (posts.length > 0) {
		sections.push(
			[
				"---",
				"",
				"# Blog Posts",
				"",
				...posts.flatMap((post) => [
					`## ${post.title}`,
					"",
					`URL: ${baseUrl}/blog/${post.slug}`,
					`Date: ${post.date}`,
					...(post.lastUpdated ? [`Last updated: ${post.lastUpdated}`] : []),
					`Author: ${post.author.name}`,
					"",
					contentMarkdown(post.content),
					"",
				]),
			].join("\n"),
		);
	}

	// FAQ section
	sections.push(
		[
			"---",
			"",
			"# FAQ",
			"",
			`URL: ${baseUrl}/`,
			"",
			...FAQ_ITEMS.flatMap((item) => [
				`## ${englishText(item.question)}`,
				"",
				englishText(item.answer),
				"",
			]),
		].join("\n"),
	);

	const content = sections.join("\n\n");

	return new Response(content, {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
}
