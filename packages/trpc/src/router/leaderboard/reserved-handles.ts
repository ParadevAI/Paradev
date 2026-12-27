import { SUPPORTED_LOCALES } from "@superset/i18n/locales";

const ROUTES = [
	"agent-orchestration",
	"android",
	"automations",
	"blog",
	"browser",
	"changelog",
	"cloud",
	"community",
	"compare",
	"conductor",
	"contact",
	"download",
	"enterprise",
	"factory-2026",
	"fight",
	"get-app",
	"ios",
	"join-us",
	"leaderboard",
	"marketplace",
	"mcp-install",
	"md",
	"media",
	"mobile",
	"multiplayer-coding-agents",
	"orca",
	"pages",
	"parallel-coding-agents",
	"people",
	"plugins",
	"pricing",
	"reviews",
	"roadmap",
	"skills",
	"starchart",
	"stats",
	"t3-code",
	"team",
	"the-production-run",
	"user",
	"users",
] as const;

const LEGAL = [
	"dpa",
	"legal",
	"privacy",
	"security",
	"subprocessors",
	"terms",
] as const;

const WELL_KNOWN = [
	"agents.md",
	"api",
	"auth.md",
	"changelog.xml",
	"favicon.ico",
	"feed.xml",
	"index.md",
	"llms-full.txt",
	"llms.md",
	"llms.txt",
	"manifest.json",
	"opengraph-image",
	"robots.txt",
	"schemamap.xml",
	"schemas",
	"sitemap.xml",
	"well-known",
] as const;

const FUTURE = [
	"about",
	"account",
	"admin",
	"billing",
	"careers",
	"cli",
	"dashboard",
	"desktop",
	"docs",
	"events",
	"explore",
	"help",
	"home",
	"integrations",
	"invite",
	"jobs",
	"login",
	"logout",
	"new",
	"onboarding",
	"orgs",
	"partners",
	"press",
	"pricing-faq",
	"privacy-policy",
	"profile",
	"search",
	"settings",
	"signin",
	"signup",
	"sitemap",
	"sitemaps",
	"status",
	"support",
	"trust",
] as const;

const BRANDS = [
	"anthropic",
	"apple",
	"aws",
	"azure",
	"claude",
	"cursor",
	"github",
	"gitlab",
	"google",
	"linear",
	"meta",
	"microsoft",
	"netlify",
	"notion",
	"openai",
	"slack",
	"stripe",
	"superset",
	"vercel",
] as const;

export const RESERVED_HANDLES: ReadonlySet<string> = new Set<string>([
	...ROUTES,
	...LEGAL,
	...WELL_KNOWN,
	...FUTURE,
	...BRANDS,
	...SUPPORTED_LOCALES.map((locale) => locale.toLowerCase()),
]);

export function isReservedHandle(handle: string): boolean {
	return RESERVED_HANDLES.has(handle.trim().toLowerCase());
}

/**
 * The shape `handleSchema` enforces, 2 to 39 characters, shared with it so the
 * two cannot disagree. `isProfileHandle` decides whether a bare URL segment is
 * routed to a profile page, and that page passes the segment straight to the
 * API as a handle, so a segment this admits and the schema refuses becomes an
 * unhandled input-validation rejection mid-render.
 */
export const HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,38}$/;

export function isProfileHandle(segment: string): boolean {
	const candidate = segment.toLowerCase();
	return HANDLE_PATTERN.test(candidate) && !RESERVED_HANDLES.has(candidate);
}
