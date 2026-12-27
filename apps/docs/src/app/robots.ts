import { COMPANY } from "@superset/shared/constants";
import type { MetadataRoute } from "next";

const NAMED_CRAWLERS = [
	"Googlebot",
	"Bingbot",
	"GPTBot",
	"ChatGPT-User",
	"OAI-SearchBot",
	"ClaudeBot",
	"Claude-User",
	"Claude-SearchBot",
	"PerplexityBot",
	"Perplexity-User",
	"Google-Extended",
	"Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
	// A named group replaces the * group for that crawler, so each one repeats
	// the disallow. Raw markdown routes stay crawlable: their noindex header
	// only works when crawlers can fetch them.
	const rule = (userAgent: string) => ({
		userAgent,
		allow: "/",
		disallow: ["/api/"],
	});
	return {
		rules: [rule("*"), ...NAMED_CRAWLERS.map(rule)],
		sitemap: `${COMPANY.DOCS_URL}/sitemap.xml`,
	};
}
