import { COMPANY } from "@superset/shared/constants";
import { isProfileHandle } from "@superset/trpc/leaderboard-reserved-handles";
import type { MetadataRoute } from "next";
import { contentLocales, localeUrl } from "@/app/[lang]/metadata";
import {
	fetchPublicHandles,
	fetchStandings,
	type StandingRow,
} from "@/app/[lang]/utils/fetchLeaderboard";
import { getBlogPosts } from "@/lib/blog";
import { getCategoryPages } from "@/lib/category";
import { getChangelogEntries } from "@/lib/changelog";
import { getComparisonPages } from "@/lib/compare";
import { getAllLegalSlugs, getLegalPage } from "@/lib/legal";
import { themeListings } from "@/lib/marketplace";
import { getAllPeople } from "@/lib/people";
import { indexedProfileHandles } from "@/lib/profile-indexing";

async function listProfileHandles() {
	"use cache";
	return fetchPublicHandles();
}

const STANDINGS_PAGE_SIZE = 100;
const STANDINGS_MAX_OFFSET = 1_000;

// Reads all-time standings until a row falls below the cutoff, so every
// profile tied at the cutoff rank is included.
async function listIndexedProfileHandles(): Promise<string[]> {
	"use cache";
	const rows: StandingRow[] = [];
	for (
		let offset = 0;
		offset <= STANDINGS_MAX_OFFSET;
		offset += STANDINGS_PAGE_SIZE
	) {
		const page = await fetchStandings({
			period: "all",
			metric: "tokens",
			limit: STANDINGS_PAGE_SIZE,
			offset,
		});
		if (!page) throw new Error("all-time standings unavailable");
		rows.push(...page.rows);
		const indexed = indexedProfileHandles(rows);
		if (!page.hasMore || indexed.length < rows.length) return indexed;
	}
	return indexedProfileHandles(rows);
}

export const SITEMAP_GROUPS = [
	"pages",
	"compare",
	"blog",
	"changelog",
	"team",
	"marketplace",
	"profiles",
] as const;

export type SitemapGroup = (typeof SITEMAP_GROUPS)[number];

export function isSitemapGroup(value: string): value is SitemapGroup {
	return (SITEMAP_GROUPS as readonly string[]).includes(value);
}

export async function buildSitemapGroups(): Promise<
	Record<SitemapGroup, MetadataRoute.Sitemap>
> {
	const baseUrl = COMPANY.MARKETING_URL;

	const staticPages: MetadataRoute.Sitemap = [
		{
			url: `${baseUrl}/cloud`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/conductor`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/t3-code`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/orca`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/mobile`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/pages`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/automations`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/browser`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/plugins`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: baseUrl,
			changeFrequency: "weekly",
			priority: 1.0,
		},
		{
			url: `${baseUrl}/marketplace`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/marketplace/plugins`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/marketplace/themes`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/marketplace/agents`,
			changeFrequency: "weekly",
			priority: 0.7,
		},
		{
			url: `${baseUrl}/blog`,
			changeFrequency: "daily",
			priority: 0.9,
		},
		{
			url: `${baseUrl}/changelog`,
			changeFrequency: "weekly",
			priority: 0.9,
		},
		{
			url: `${baseUrl}/land/black-friday`,
			changeFrequency: "weekly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/pricing`,
			changeFrequency: "monthly",
			priority: 0.9,
		},
		{
			url: `${baseUrl}/team`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/careers`,
			changeFrequency: "monthly",
			priority: 0.7,
		},
		{
			url: `${baseUrl}/compare`,
			changeFrequency: "weekly",
			priority: 0.9,
		},
		{
			url: `${baseUrl}/community`,
			changeFrequency: "monthly",
			priority: 0.5,
		},
		{
			url: `${baseUrl}/enterprise`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/mcp-install`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/factory-2026`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/the-production-run`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/leaderboard`,
			changeFrequency: "daily",
			priority: 0.8,
		},
		{
			url: `${baseUrl}/stats`,
			changeFrequency: "daily",
			priority: 0.7,
		},
		{
			url: `${baseUrl}/roadmap`,
			changeFrequency: "weekly",
			priority: 0.7,
		},
		{
			url: `${baseUrl}/press`,
			changeFrequency: "weekly",
			priority: 0.6,
		},
		{
			url: `${baseUrl}/contact`,
			changeFrequency: "monthly",
			priority: 0.6,
		},
	];

	const posts = getBlogPosts();
	const blogPages: MetadataRoute.Sitemap = posts.map((post) => ({
		url: `${baseUrl}/blog/${post.slug}`,
		lastModified: new Date(post.lastUpdated ?? post.date),
		changeFrequency: "monthly" as const,
		priority: 0.8,
	}));

	const changelogEntries = getChangelogEntries();
	const changelogPages: MetadataRoute.Sitemap = changelogEntries.map(
		(entry) => ({
			url: `${baseUrl}/changelog/${entry.slug}`,
			lastModified: new Date(entry.date),
			changeFrequency: "monthly" as const,
			priority: 0.8,
		}),
	);

	const people = getAllPeople();
	const teamPages: MetadataRoute.Sitemap = people.map((person) => ({
		url: `${baseUrl}/team/${person.id}`,
		changeFrequency: "monthly" as const,
		priority: 0.7,
	}));

	const categoryPages: MetadataRoute.Sitemap = getCategoryPages().map(
		(page) => ({
			url: `${baseUrl}${page.url}`,
			lastModified: new Date(page.lastUpdated || page.date),
			changeFrequency: "weekly" as const,
			priority: 0.9,
		}),
	);

	const comparisonPages: MetadataRoute.Sitemap = getComparisonPages().map(
		(page) => ({
			url: `${baseUrl}/compare/${page.slug}`,
			lastModified: new Date(page.lastUpdated || page.date),
			changeFrequency: "weekly" as const,
			priority: 0.9,
		}),
	);

	const legalPages: MetadataRoute.Sitemap = getAllLegalSlugs().map((slug) => {
		const page = getLegalPage(slug);
		return {
			url: `${baseUrl}/${slug}`,
			lastModified: page?.lastUpdated ? new Date(page.lastUpdated) : undefined,
			changeFrequency: "yearly" as const,
			priority: 0.3,
		};
	});

	const themePages: MetadataRoute.Sitemap = themeListings.map((theme) => ({
		url: `${baseUrl}/marketplace/themes/${theme.slug}`,
		changeFrequency: "monthly" as const,
		priority: 0.6,
	}));

	// Only translated content has independently indexable locale variants.
	// English-only articles remain accessible with translated navigation, but
	// their canonical URL is the bare English path.
	const expand = (entry: MetadataRoute.Sitemap[number]) => {
		const path = entry.url === baseUrl ? "/" : entry.url.slice(baseUrl.length);
		const locales = contentLocales(path);
		if (locales.length === 1) return [entry];
		const languages: Record<string, string> = {
			"x-default": localeUrl("en", path),
		};
		for (const locale of locales) {
			languages[locale] = localeUrl(locale, path);
		}
		return locales.map((locale) => ({
			...entry,
			url: localeUrl(locale, path),
			alternates: { languages },
		}));
	};

	// Profiles are listed once at their canonical bare URL. Expanding each of
	// them across every locale with a full alternates map multiplies the file
	// by the square of the locale count and blew past Vercel's 19 MB ISR cap.
	const [handles, indexed] = await Promise.all([
		listProfileHandles(),
		listIndexedProfileHandles(),
	]).catch((error) => {
		console.error("[marketing/sitemap] handles error:", error);
		return [[], []];
	});
	const indexedHandles = new Set(indexed);
	// A handle claimed before it was reserved has no page: the proxy only
	// routes handles that pass isProfileHandle.
	const profilePages: MetadataRoute.Sitemap = handles
		.filter(
			(profile) =>
				indexedHandles.has(profile.handle) && isProfileHandle(profile.handle),
		)
		.map((profile) => ({
			url: `${baseUrl}/${profile.handle}`,
			lastModified: profile.lastPublishedAt ?? undefined,
			changeFrequency: "daily" as const,
			priority: 0.6,
		}));

	return {
		pages: [...staticPages, ...categoryPages, ...legalPages].flatMap(expand),
		compare: comparisonPages.flatMap(expand),
		blog: blogPages.flatMap(expand),
		changelog: changelogPages.flatMap(expand),
		team: teamPages.flatMap(expand),
		marketplace: themePages.flatMap(expand),
		profiles: profilePages,
	};
}

export async function buildSitemapEntries(): Promise<MetadataRoute.Sitemap> {
	return Object.values(await buildSitemapGroups()).flat();
}
