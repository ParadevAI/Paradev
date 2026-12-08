import { describe, expect, mock, spyOn, test } from "bun:test";
import { SUPPORTED_LOCALES } from "@superset/i18n";
import { COMPANY } from "@superset/shared/constants";
import * as blog from "@/lib/blog";
import * as compare from "@/lib/compare";
import { themeListings } from "@/lib/marketplace";
import {
	INDEXED_PROFILE_MAX_RANK,
	profileRobots,
} from "@/lib/profile-indexing";

// Exercise the real content inventory without calling the production API.
type Profile = { handle: string; lastPublishedAt: Date | null; rank?: number };
const sampleHandles: Profile[] = [
	{
		handle: "example-engineer",
		lastPublishedAt: new Date("2026-09-01"),
		rank: 1,
	},
	{ handle: "undated-engineer", lastPublishedAt: null, rank: 2 },
	{ handle: "openai", lastPublishedAt: null, rank: 3 },
];
let publicHandles = sampleHandles;
mock.module("@/app/[lang]/utils/fetchLeaderboard", () => ({
	fetchParticipant: async () => null,
	fetchPublicHandles: async () => publicHandles,
}));

const {
	buildSitemapEntries: sitemap,
	buildSitemapGroups,
	SITEMAP_GROUPS,
} = await import("./sitemap-groups");

describe("marketing sitemap", () => {
	test("lists a compare page once per locale that has a translation", async () => {
		const urls = new Set((await sitemap()).map((entry) => entry.url));
		for (const locale of SUPPORTED_LOCALES) {
			const prefix = locale === "en" ? "" : `/${locale}`;
			expect(
				urls.has(
					`${COMPANY.MARKETING_URL}${prefix}/compare/superset-vs-conductor`,
				),
			).toBe(true);
			expect(
				urls.has(`${COMPANY.MARKETING_URL}${prefix}/compare/superset-vs-warp`),
			).toBe(locale === "en");
		}
	});

	test("uses recorded modification dates and omits unknown dates", async () => {
		const entries = await sitemap();
		const entryFor = (path: string) =>
			entries.find((entry) => entry.url === `${COMPANY.MARKETING_URL}${path}`);

		expect(entryFor("/pricing")).toBeDefined();
		expect(entryFor("/pricing")?.lastModified).toBeUndefined();
		expect(entryFor("/fr/pricing")?.lastModified).toBeUndefined();
		expect(entryFor("/undated-engineer")).toBeDefined();
		expect(entryFor("/undated-engineer")?.lastModified).toBeUndefined();
		expect(entryFor("/example-engineer")?.lastModified).toEqual(
			new Date("2026-09-01"),
		);
	});

	test("prefers article update dates and falls back to publication dates", async () => {
		const article = {
			slug: "updated-article",
			url: "/blog/updated-article",
			title: "Updated article",
			description: "An article with a recorded update",
			content: "Article body",
			date: "2025-01-01",
			lastUpdated: "2025-02-01",
		};
		const post: blog.BlogPost = {
			...article,
			category: "Engineering",
			author: { id: "author", name: "Author", role: "Engineer", content: "" },
		};
		const blogSpy = spyOn(blog, "getBlogPosts").mockReturnValue([
			post,
			{ ...post, slug: "original-article", lastUpdated: undefined },
		]);
		const compareSpy = spyOn(compare, "getComparisonPages").mockReturnValue([
			{ ...article, type: "tutorial", competitors: [], keywords: [] },
			{
				...article,
				slug: "original-comparison",
				lastUpdated: undefined,
				type: "tutorial",
				competitors: [],
				keywords: [],
			},
		]);
		try {
			const dates = new Map(
				(await sitemap()).map((entry) => [entry.url, entry.lastModified]),
			);
			for (const path of [
				"/blog/updated-article",
				"/compare/updated-article",
			]) {
				expect(dates.get(`${COMPANY.MARKETING_URL}${path}`)).toEqual(
					new Date("2025-02-01"),
				);
			}
			for (const path of [
				"/blog/original-article",
				"/compare/original-comparison",
			]) {
				expect(dates.get(`${COMPANY.MARKETING_URL}${path}`)).toEqual(
					new Date("2025-01-01"),
				);
			}
		} finally {
			blogSpy.mockRestore();
			compareSpy.mockRestore();
		}
	});

	test("lists canonical articles and profiles once and omits nonexistent discovery variants", async () => {
		const entries = await sitemap();
		const urls = entries.map((entry) => entry.url);

		expect(urls.some((url) => url.endsWith("/llms.txt"))).toBe(false);
		expect(
			urls.filter((url) => url.includes("/compare/superset-vs-warp")),
		).toEqual([`${COMPANY.MARKETING_URL}/compare/superset-vs-warp`]);
		expect(urls.filter((url) => url.endsWith("/example-engineer"))).toEqual([
			`${COMPANY.MARKETING_URL}/example-engineer`,
		]);
		expect(urls).toContain(`${COMPANY.MARKETING_URL}/fr`);
		expect(urls).toContain(`${COMPANY.MARKETING_URL}/fr/pricing`);
		expect(new Set(urls).size).toBe(urls.length);
	});

	test("lists /mobile in every locale", async () => {
		const urls = (await sitemap()).map((entry) => entry.url);
		expect(urls).toContain(`${COMPANY.MARKETING_URL}/mobile`);
		expect(urls).toContain(`${COMPANY.MARKETING_URL}/fr/mobile`);
	});
});

describe("marketing sitemap groups", () => {
	test("omits reserved handles the site does not serve", async () => {
		const { profiles } = await buildSitemapGroups();
		expect(profiles.map((entry) => entry.url)).not.toContain(
			`${COMPANY.MARKETING_URL}/openai`,
		);
	});

	test("lists a profile exactly when its page is indexable, ties at the cutoff included", async () => {
		const cutoff = INDEXED_PROFILE_MAX_RANK;
		const ranks = [
			...Array.from({ length: cutoff - 1 }, (_, index) => index + 1),
			cutoff,
			cutoff,
			cutoff + 2,
		];
		publicHandles = ranks.map((rank, index) => ({
			handle: `engineer-${index + 1}`,
			lastPublishedAt: null,
			rank,
		}));
		try {
			const urls = new Set(
				(await buildSitemapGroups()).profiles.map((entry) => entry.url),
			);
			for (const profile of publicHandles) {
				expect(urls.has(`${COMPANY.MARKETING_URL}/${profile.handle}`)).toBe(
					!profileRobots(profile.rank ?? 0),
				);
			}
			expect(urls.size).toBe(cutoff + 1);
		} finally {
			publicHandles = sampleHandles;
		}
	});

	test("falls back to the top handles by position when the API sends no rank", async () => {
		publicHandles = Array.from(
			{ length: INDEXED_PROFILE_MAX_RANK + 20 },
			(_, index) => ({
				handle: `engineer-${index + 1}`,
				lastPublishedAt: null,
			}),
		);
		try {
			const urls = (await buildSitemapGroups()).profiles.map(
				(entry) => entry.url,
			);
			expect(urls).toHaveLength(INDEXED_PROFILE_MAX_RANK);
			expect(urls.at(-1)).toBe(
				`${COMPANY.MARKETING_URL}/engineer-${INDEXED_PROFILE_MAX_RANK}`,
			);
		} finally {
			publicHandles = sampleHandles;
		}
	});

	test("lists each theme once at its English URL", async () => {
		const { marketplace } = await buildSitemapGroups();
		expect(marketplace.map((entry) => entry.url)).toEqual(
			themeListings.map(
				(theme) => `${COMPANY.MARKETING_URL}/marketplace/themes/${theme.slug}`,
			),
		);
		expect(marketplace.every((entry) => !entry.alternates)).toBe(true);
	});

	test("puts every URL in exactly one non-empty group", async () => {
		const groups = await buildSitemapGroups();
		expect(Object.keys(groups).sort()).toEqual([...SITEMAP_GROUPS].sort());
		const urls = Object.values(groups).flatMap((entries) =>
			entries.map((entry) => entry.url),
		);
		expect(new Set(urls).size).toBe(urls.length);
		for (const group of SITEMAP_GROUPS) {
			expect(groups[group].length).toBeGreaterThan(0);
		}
		expect(
			groups.compare.every((entry) => entry.url.includes("/compare/")),
		).toBe(true);
	});
});
