import type { I18n, MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { isSupportedLocale, type SupportedLocale } from "@superset/i18n";
import { getI18nInstance, preloadServerLocale } from "@superset/i18n/server";
import type { PlanFamily } from "@superset/shared/billing";
import { BRAND } from "@superset/shared/brand";
import { COMPANY } from "@superset/shared/constants";
import {
	COMPARISON_SECTIONS,
	type ComparisonValue,
} from "@superset/shared/plan-comparison";
import { MCP_CAPABILITIES } from "@/app/[lang]/mcp-install/components/McpCapabilities/constants";
import { hasLocalizedContent, localeUrl } from "@/app/[lang]/metadata";
import { TESTIMONIALS as MOBILE_TESTIMONIALS } from "@/app/[lang]/mobile/components/MobileTestimonials/constants";
import {
	ENTERPRISE_TIER,
	PRICING_FAQ_ITEMS,
	pricingTiers,
} from "@/app/[lang]/pricing/constants";
import { checkoutHref } from "@/app/[lang]/pricing/utils/checkoutHref";
import { faqAnswer } from "@/app/[lang]/pricing/utils/faqAnswer";
import { fetchPlanCatalog } from "@/app/[lang]/pricing/utils/fetchPlanCatalog";
import {
	comparisonValue,
	seatPrice,
} from "@/app/[lang]/pricing/utils/planDisplay";
import {
	faqShown,
	featureShown,
	featureValues,
	planPriceValues,
} from "@/app/[lang]/pricing/utils/planPriceValues";
import { REVIEW_SECTIONS, REVIEWS } from "@/app/[lang]/reviews/constants";
import { fetchParticipant } from "@/app/[lang]/utils/fetchLeaderboard";
import { env } from "@/env";
import { getBlogPost } from "@/lib/blog";
import { getCategoryPage } from "@/lib/category";
import { getChangelogEntry } from "@/lib/changelog";
import { getPricedComparisonPage } from "@/lib/compare-prices";
import { contentMarkdown } from "@/lib/content-markdown";
import { normalizeContentDate } from "@/lib/content-utils";
import { getLegalPage } from "@/lib/legal";
import {
	buildFrontmatter,
	MARKDOWN_TWIN_HEADERS,
	MCP_SERVER_URL,
} from "@/lib/llms";
import { localizeMarkdownLinks } from "@/lib/localized-mdx";
import { markdownNotFound } from "@/lib/markdown-not-found";
import { getAllPeople } from "@/lib/people";
import { renderProfileMarkdown } from "@/lib/profile-markdown";

interface MarkdownPage {
	title: string;
	url: string;
	date?: string;
	lastUpdated?: string;
	author?: string;
	description?: string;
	content: string;
}

// Pricing copy lives as Lingui message descriptors; this feed is plain text
// for LLM clients, so every descriptor is rendered before it is joined.
function text(i18n: I18n, value: string | MessageDescriptor): string {
	return typeof value === "string" ? value : i18n._(value);
}

function cell(i18n: I18n, value: ComparisonValue | null): string {
	if (value === true) return "Yes";
	if (value === false || value === null) return "No";
	return text(i18n, value);
}

function pricingPage(i18n: I18n, catalog: PlanFamily[]): MarkdownPage {
	const baseUrl = COMPANY.MARKETING_URL;
	const prices = planPriceValues(catalog, i18n);
	const allTiers = pricingTiers(catalog);
	const tierName = (tier: (typeof allTiers)[number]) =>
		typeof tier.name === "string" ? tier.name : text(i18n, tier.name);
	const tiers = allTiers.map((tier) => {
		const { price: tierPrice } = tier;
		const set = prices.byFamily[tier.id];
		const price =
			tierPrice.kind === "seat" && set
				? [
						`${seatPrice(set, false).display} ${text(i18n, tierPrice.note)} (${text(i18n, tierPrice.monthlyCadence)})`,
						...(set.hasYearlyDiscount
							? [
									`or ${seatPrice(set, true).display} ${text(i18n, tierPrice.note)} (${i18n._({ ...tierPrice.yearlyCadence, values: { yearlyTotal: set.yearlyTotal } })})`,
								]
							: []),
					].join("; ")
				: tierPrice.kind === "seat"
					? ""
					: `${text(i18n, tierPrice.display)} (${text(i18n, tierPrice.note)})`;
		return [
			`### ${tierName(tier)}`,
			"",
			text(i18n, tier.description),
			"",
			`- **Price**: ${price}`,
			...tier.features
				.filter((feature) => featureShown(feature, set))
				.flatMap((feature) => [
					`- ${i18n._({ ...feature.label, values: featureValues(set) })}`,
					...[feature.detail, feature.info?.body]
						.filter((line) => line !== undefined)
						.map(
							(line) =>
								`  - ${i18n._({ ...line, values: featureValues(set) })}`,
						),
				]),
			`- [${i18n._({ ...tier.cta.label, values: { plan: tierName(tier) } })}](${tier.price.kind === "seat" ? checkoutHref(env.NEXT_PUBLIC_WEB_URL, tier.id, Boolean(set?.hasYearlyDiscount)) : tier.cta.href.startsWith("/") ? baseUrl + tier.cta.href : tier.cta.href})`,
			"",
		];
	});
	const tierNames = allTiers.map(tierName);
	const comparison = COMPARISON_SECTIONS.flatMap((section) => [
		`### ${text(i18n, section.title)}`,
		"",
		`| | ${tierNames.join(" | ")} |`,
		`|---|${tierNames.map(() => "---").join("|")}|`,
		...section.rows.map(
			(row) =>
				`| ${text(i18n, row.label)} | ${allTiers.map((tier) => cell(i18n, comparisonValue(row, tier, prices))).join(" | ")} |`,
		),
		"",
	]);
	const faq = PRICING_FAQ_ITEMS.filter((item) =>
		faqShown(item, prices),
	).flatMap((item) => {
		const answer = faqAnswer(item, prices, i18n);
		return [
			`### ${text(i18n, item.question)}`,
			"",
			answer.lead,
			"",
			...(answer.list.length
				? [...answer.list.map((line) => `- ${line}`), ""]
				: []),
			...answer.more.flatMap((paragraph) => [paragraph, ""]),
		];
	});
	return {
		title: `${BRAND.NAME} pricing`,
		url: `${baseUrl}/pricing`,
		description: `Free for individuals. ${prices.planPrices ? `${prices.planPrices}. ` : ""}Enterprise adds SSO, SCIM, audit logs, and an SLA.`,
		content: [
			"## Plans",
			"",
			...tiers.flat(),
			"## Compare plans",
			"",
			...comparison,
			"## FAQ",
			"",
			...faq,
		].join("\n"),
	};
}

function mcpInstallPage(i18n: I18n): MarkdownPage {
	const baseUrl = COMPANY.MARKETING_URL;
	const docsUrl = COMPANY.DOCS_URL;
	return {
		title: `Install the ${BRAND.NAME} MCP server in your client`,
		url: `${baseUrl}/mcp-install`,
		description: `Connect Claude, Codex, Cursor, or any MCP client to ${BRAND.NAME}. Create tasks, spin up workspaces, launch agents, and run automations straight from your AI agent.`,
		content: [
			`Server URL: ${MCP_SERVER_URL} (Streamable HTTP). Authentication: OAuth 2.1 + PKCE with dynamic client registration, or a ${BRAND.NAME} API key as a Bearer token. Walkthrough: ${baseUrl}/auth.md`,
			"",
			"## Generic MCP client config",
			"",
			"```json",
			JSON.stringify(
				{ mcpServers: { superset: { type: "http", url: MCP_SERVER_URL } } },
				null,
				2,
			),
			"```",
			"",
			"## One-line installs",
			"",
			`- Claude Code: \`claude mcp add --transport http superset ${MCP_SERVER_URL}\``,
			`- Codex: \`codex mcp add superset --url ${MCP_SERVER_URL}\``,
			`- Other clients: see ${docsUrl}/mcp-server`,
			"",
			"## What the server can do",
			"",
			...MCP_CAPABILITIES.map(
				(capability) =>
					`- **${text(i18n, capability.category)}**: ${text(i18n, capability.description)}`,
			),
			"",
			"## Resources",
			"",
			`- [MCP server docs](${docsUrl}/mcp-server)`,
			`- [MCP server card](${baseUrl}/.well-known/mcp/server-card.json): full tool catalog with input schemas`,
			`- [Agent auth guide](${baseUrl}/auth.md)`,
		].join("\n"),
	};
}

function teamPage(): MarkdownPage {
	const baseUrl = COMPANY.MARKETING_URL;
	const people = getAllPeople();
	return {
		title: `About ${BRAND.NAME}`,
		url: `${baseUrl}/team`,
		description: `What ${BRAND.NAME} is, who builds it, and who it's for. A San Francisco team of three ex-YC CTOs building the workspace for parallel coding agents.`,
		content: [
			"## Team",
			"",
			...people.flatMap((person) => [
				`### ${person.name}`,
				"",
				person.role,
				...(person.bio ? ["", person.bio] : []),
				...(person.github ? [`- GitHub: ${person.github}`] : []),
				...(person.twitter ? [`- X: ${person.twitter}`] : []),
				...(person.linkedin ? [`- LinkedIn: ${person.linkedin}`] : []),
				"",
			]),
			"## Contact",
			"",
			`- Team: ${COMPANY.TEAM_EMAIL}`,
			`- [Join us](${COMPANY.JOIN_US_URL})`,
		].join("\n"),
	};
}

function enterprisePage(i18n: I18n): MarkdownPage {
	const baseUrl = COMPANY.MARKETING_URL;

	return {
		title: `${BRAND.NAME} for enterprise`,
		url: `${baseUrl}/enterprise`,
		description: `Bring ${BRAND.NAME} to your team. Enterprise plans add SSO, SCIM, audit logs, an uptime SLA, and custom contracts.`,
		content: [
			"## What Enterprise includes",
			"",
			...ENTERPRISE_TIER.features.map(
				(feature) => `- ${text(i18n, feature.label)}`,
			),
			"",
			"## Where your code runs",
			"",
			`On your machines. Repos, worktrees, terminal output, and agent sessions stay local by default; cloud sync covers account and organization metadata only. Model calls go to your AI provider, and pass through the ${BRAND.NAME} router if you use a Managed agent account.`,
			"",
			"## Get in touch",
			"",
			`- Contact sales: ${baseUrl}/enterprise`,
			`- Security and compliance: ${COMPANY.TRUST_URL}`,
			`- Email: ${COMPANY.SALES_EMAIL}`,
		].join("\n"),
	};
}

function reviewsPage(i18n: I18n): MarkdownPage {
	const reviews = new Map(REVIEWS.map((review) => [review.id, review]));
	const entry = ({
		author,
		role,
		quote,
		href,
		investor,
	}: {
		author: string;
		role: string;
		quote: string;
		href?: string;
		investor?: boolean;
	}) => [
		...quote.split("\n").map((line) => `> ${line}`.trimEnd()),
		"",
		[
			`${author}, ${role}`,
			...(investor ? [i18n._(msg({ message: "Paradev investor" }))] : []),
			...(href ? [href] : []),
		].join(" | "),
		"",
	];
	return {
		title: i18n._(msg({ message: "Paradev reviews" })),
		url: `${COMPANY.MARKETING_URL}/reviews`,
		description: i18n._(
			msg({
				message:
					"What people say about Paradev, which was called Superset until October 2026.",
			}),
		),
		content: [
			i18n._(
				msg({
					message:
						"We chose these quotes. Posts from X link to the original, and “…” marks text we left out. Investors in Paradev are labeled.",
				}),
			),
			"",
			...REVIEW_SECTIONS.flatMap((section) => [
				`## ${i18n._(section.title)}`,
				"",
				...section.reviewIds.flatMap((id) => {
					const review = reviews.get(id);
					if (!review) return [];
					if (review.directMessage) {
						return entry({
							author: review.author,
							role: [
								...(review.role ? [i18n._(review.role)] : []),
								i18n._(msg({ message: "Direct message" })),
							].join(" | "),
							quote: review.content,
						});
					}
					return entry({
						author: review.author,
						role: review.role ? i18n._(review.role) : review.handle,
						quote: review.content,
						href: review.url,
						investor: review.investor,
					});
				}),
			]),
			`## ${i18n._(msg({ message: "Using the mobile app" }))}`,
			"",
			...MOBILE_TESTIMONIALS.flatMap((testimonial) =>
				entry({
					author: testimonial.name,
					role: i18n._(testimonial.role),
					quote: i18n._(testimonial.quote),
					href: testimonial.href,
					investor: testimonial.investor,
				}),
			),
		].join("\n"),
	};
}

const STATIC_PAGES: Record<
	string,
	(i18n: I18n) => MarkdownPage | Promise<MarkdownPage>
> = {
	pricing: async (i18n) => pricingPage(i18n, await fetchPlanCatalog()),
	"mcp-install": mcpInstallPage,
	reviews: reviewsPage,
	team: teamPage,
	enterprise: enterprisePage,
};

async function loadPage(
	i18n: I18n,
	section: string,
	slug: string,
	locale: SupportedLocale,
): Promise<MarkdownPage | undefined> {
	const baseUrl = COMPANY.MARKETING_URL;
	if (section === "page") {
		return STATIC_PAGES[slug]?.(i18n);
	}
	if (section === "blog") {
		const post = getBlogPost(slug);
		if (!post) return undefined;
		return {
			title: post.title,
			url: `${baseUrl}/blog/${post.slug}`,
			date: post.date,
			lastUpdated: post.lastUpdated,
			author: post.author.name,
			description: post.description,
			content: contentMarkdown(post.content),
		};
	}
	if (section === "compare") {
		const contentLocale = hasLocalizedContent(`/compare/${slug}`, locale)
			? locale
			: "en";
		const page = await getPricedComparisonPage(slug, contentLocale);
		if (!page) return undefined;
		return {
			title: page.title,
			url: `${baseUrl}/compare/${page.slug}`,
			date: page.lastUpdated ?? page.date,
			description: page.description,
			content: contentMarkdown(
				localizeMarkdownLinks(page.content, contentLocale),
			),
		};
	}
	if (section === "category") {
		const page = getCategoryPage(slug);
		if (!page) return undefined;
		return {
			title: page.title,
			url: `${baseUrl}${page.url}`,
			date: page.lastUpdated ?? page.date,
			description: page.description,
			content: contentMarkdown(page.content),
		};
	}
	if (section === "legal") {
		const page = getLegalPage(slug);
		if (!page) return undefined;
		return {
			title: page.title,
			url: `${baseUrl}/${page.slug}`,
			lastUpdated: normalizeContentDate(page.lastUpdated, {
				fallbackToNow: false,
			}),
			description: page.description,
			content: contentMarkdown(page.content),
		};
	}
	if (section === "user") {
		const profile = await fetchParticipant(slug.toLowerCase(), {
			period: "all",
		});
		if (!profile) return undefined;
		const tier = profile.factory?.tier ?? 0;
		return {
			title: `${profile.name ?? profile.handle} (@${profile.handle})`,
			url: `${baseUrl}/${profile.handle}`,
			description: `Rank #${profile.rank} of ${profile.total} on the ${BRAND.NAME} leaderboard, tier ${tier}.`,
			content: renderProfileMarkdown(profile),
		};
	}
	if (section === "changelog") {
		const entry = getChangelogEntry(slug);
		if (!entry || entry.draft) return undefined;
		return {
			title: entry.title,
			url: `${baseUrl}/changelog/${entry.slug}`,
			date: entry.date,
			description: entry.description,
			content: contentMarkdown(entry.content),
		};
	}
	return undefined;
}

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ lang: string; path: string[] }> },
) {
	// Route handlers run outside RSC. Resolve their explicit URL params and
	// pass the locale instance to utilities instead of using React's cache.
	const { lang, path } = await params;
	if (!isSupportedLocale(lang)) return markdownNotFound();
	await preloadServerLocale(lang);
	const i18n = getI18nInstance(lang);
	const locale = lang;
	const [section, slug] = path;
	let page: MarkdownPage | undefined;
	try {
		page =
			path.length === 2 && section && slug
				? await loadPage(i18n, section, slug, locale)
				: undefined;
	} catch (error) {
		console.error("[marketing/md] page load failed:", error);
		return new Response("Temporarily unavailable\n", {
			status: 503,
			headers: {
				"content-type": "text/markdown; charset=utf-8",
				"cache-control": "no-store",
				"retry-after": "30",
			},
		});
	}
	if (!page) {
		return markdownNotFound();
	}

	const pagePath = page.url.slice(COMPANY.MARKETING_URL.length);
	const canonical = localeUrl(
		hasLocalizedContent(pagePath, locale) ? locale : "en",
		pagePath,
	);

	const lines = [
		...buildFrontmatter({
			title: page.title,
			description: page.description ?? page.title,
			canonical,
			lastUpdated: page.lastUpdated ?? page.date,
		}),
		`# ${page.title}`,
		"",
		...(page.description ? [page.description, ""] : []),
		`URL: ${canonical}`,
		...(page.date ? [`Date: ${page.date}`] : []),
		...(page.lastUpdated ? [`Last updated: ${page.lastUpdated}`] : []),
		...(page.author ? [`Author: ${page.author}`] : []),
		"",
		page.content,
		"",
	];

	return new Response(lines.join("\n"), { headers: MARKDOWN_TWIN_HEADERS });
}
