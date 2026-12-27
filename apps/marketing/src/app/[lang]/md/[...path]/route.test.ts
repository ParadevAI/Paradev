import { expect, mock, test } from "bun:test";
import { COMPANY } from "@superset/shared/constants";
import { TESTIMONIALS as MOBILE_TESTIMONIALS } from "@/app/[lang]/mobile/components/MobileTestimonials/constants";
import { REVIEWS } from "@/app/[lang]/reviews/constants";
import { getBlogPosts } from "@/lib/blog";
import { getComparisonPage } from "@/lib/compare";

mock.module("server-only", () => ({}));
mock.module("@/app/[lang]/utils/leaderboardClient", () => ({
	leaderboardClient: {},
}));
function family(
	key: string,
	seatPrice: number,
	gbMinutesPerSeat: number | null,
	advertisedGbHoursPerSeat: number | null,
	environments: number | null,
) {
	return {
		family: key,
		name: key[0]?.toUpperCase() + key.slice(1),
		displayOrder: seatPrice,
		monthly: { id: key, name: key, interval: "month", seatPrice },
		yearly: null,
		legacy: [],
		gbMinutesPerSeat,
		advertisedGbHoursPerSeat,
		overagePerGbHour: 0.06,
		pack: gbMinutesPerSeat ? { gbMinutes: 1000, price: 1 } : null,
		environments,
		maxSeats: null,
		largestMachineSize: { pro: "large", team: "xlarge", ultra: "2xlarge" }[key],
	};
}
mock.module("@/app/[lang]/pricing/utils/fetchPlanCatalog", () => ({
	fetchPlanCatalog: async () => [
		family("pro", 20, null, null, null),
		family("team", 60, 72000, 1200, 5),
		family("ultra", 200, 240000, 4000, 10),
	],
}));
const { GET } = await import("./route");

test("blog Markdown preserves publication dates alongside recorded updates", async () => {
	const posts = getBlogPosts();
	const updated = posts.find(
		(post) => post.lastUpdated && post.lastUpdated !== post.date,
	);
	const original = posts.find((post) => !post.lastUpdated);
	if (!updated || !original)
		throw new Error("Expected updated and original blog articles");

	for (const post of [updated, original]) {
		const response = await GET(
			new Request(`https://superset.sh/md/blog/${post.slug}`),
			{
				params: Promise.resolve({ lang: "en", path: ["blog", post.slug] }),
			},
		);
		const body = await response.text();
		expect(response.status).toBe(200);
		expect(body).toContain(`\nDate: ${post.date}\n`);
		expect(body).toContain(`last-updated: ${post.lastUpdated ?? post.date}\n`);
		if (post.lastUpdated) {
			expect(body).toContain(`\nLast updated: ${post.lastUpdated}\n`);
		} else {
			expect(body).not.toContain("\nLast updated:");
		}
	}
});

test("pricing Markdown compares the cloud rows from the catalog", async () => {
	const response = await GET(
		new Request("https://superset.sh/md/page/pricing"),
		{ params: Promise.resolve({ lang: "en", path: ["page", "pricing"] }) },
	);
	const body = await response.text();
	expect(response.status).toBe(200);
	expect(body).toContain("### Cloud workspaces\n");
	expect(body).toContain("| | Free | Pro | Team | Ultra | Enterprise |");
	expect(body).toContain(
		"| Cloud GB-hours per seat each month | No | No | 1,200 | 4,000 | Custom |\n| Cloud environments | No | No | 5 | 10 | Custom |\n| Largest machine | No | 8 vCPU · 16 GB | 16 vCPU · 32 GB | 32 vCPU · 64 GB | Custom |\n| Disk per workspace | No | No | 1 TB | 1 TB | Custom |\n| Extra GB-hours, bought as needed | No | No | $0.06 per GB-hour | $0.06 per GB-hour | Custom |",
	);
});

test("an untranslated article in another locale names its English URL", async () => {
	const [post] = getBlogPosts();
	if (!post) throw new Error("Expected a blog article");
	const response = await GET(
		new Request(`https://superset.sh/nl/md/blog/${post.slug}`),
		{ params: Promise.resolve({ lang: "nl", path: ["blog", post.slug] }) },
	);
	const body = await response.text();
	expect(response.headers.get("x-robots-tag")).toBe("noindex");
	expect(response.headers.get("vary")).toBe("Accept");
	expect(body).toContain(`\n# ${post.title}\n`);
	expect(body).toContain(`\nURL: ${COMPANY.MARKETING_URL}/blog/${post.slug}\n`);
});

test("an untranslated comparison in another locale is the English page", async () => {
	const slug = "superset-vs-warp";
	const english = getComparisonPage(slug);
	if (!english) throw new Error("Expected an English comparison");
	const response = await GET(
		new Request(`https://superset.sh/nl/md/compare/${slug}`),
		{ params: Promise.resolve({ lang: "nl", path: ["compare", slug] }) },
	);
	const body = await response.text();
	expect(body).toContain(`\n# ${english.title}\n`);
	expect(body).toContain(`\nURL: ${COMPANY.MARKETING_URL}/compare/${slug}\n`);
});

test("a translated article names its own URL and a missing one is a 404", async () => {
	const slug = "superset-vs-conductor";
	const response = await GET(
		new Request(`https://superset.sh/nl/md/compare/${slug}`),
		{ params: Promise.resolve({ lang: "nl", path: ["compare", slug] }) },
	);
	expect(await response.text()).toContain(
		`\nURL: ${COMPANY.MARKETING_URL}/nl/compare/${slug}\n`,
	);
	const missing = await GET(new Request("https://superset.sh/md/compare/x"), {
		params: Promise.resolve({ lang: "en", path: ["compare", "no-such-page"] }),
	});
	expect(missing.status).toBe(404);
});

test("the reviews page lists every quote with its source", async () => {
	const response = await GET(
		new Request("https://superset.sh/fr/md/page/reviews"),
		{ params: Promise.resolve({ lang: "fr", path: ["page", "reviews"] }) },
	);
	const body = await response.text();
	expect(response.status).toBe(200);
	expect(body).toContain(`\nURL: ${COMPANY.MARKETING_URL}/fr/reviews\n`);
	for (const review of REVIEWS) {
		expect(body).toContain(
			review.directMessage ? `\n${review.author}, ` : review.url,
		);
	}
	for (const testimonial of MOBILE_TESTIMONIALS) {
		expect(body).toContain(`\n${testimonial.name}, `);
	}
});
