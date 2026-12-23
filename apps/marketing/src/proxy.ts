import { isSupportedLocale } from "@superset/i18n";
import { isProfileHandle } from "@superset/trpc/leaderboard-reserved-handles";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
	fetchParticipant,
	fetchPublicHandles,
} from "@/app/[lang]/utils/fetchLeaderboard";
import {
	CONSENT_REGION_COOKIE,
	consentRegionForCountry,
} from "@/lib/analytics/consent-region";
import { geoFromRequestHeaders, geoServerTiming } from "@/lib/analytics/geo";
import { canonicalPathname } from "@/lib/canonical-pathname";
import { markdownRewritePath, markdownTwinHref } from "@/lib/markdown-twin";
import {
	createProfileExistence,
	type ProfileState,
} from "@/lib/profile-existence";

const LANDING_PAGES = new Set([
	"vibe-kanban-alternative",
	"claude-squad-alternative",
	"conductor-alternative",
	"claude-code-parallel-sessions",
	"claude-code-worktrees",
	"codex-cli-worktrees",
	"black-friday",
	"claude-code-gui",
	"codex-gui",
	"opencode-desktop",
	"claude-code-linux",
	"codex-linux",
	"claude-code-mobile",
	"codex-mobile",
	"open-source-coding-agents",
]);

const PROFILE_LOOKUP_TIMEOUT_MS = 3_000;
// "--" never appears in a handle, so this segment never shadows a profile.
const MISSING_PROFILE_SEGMENT = "missing--profile";

type ProfileStateLookup = (handle: string) => Promise<ProfileState>;

export function createProxy(profileState: ProfileStateLookup) {
	return async (request: NextRequest) => {
		const response =
			(await route(request, profileState)) ?? NextResponse.next();
		return decorate(request, response);
	};
}

export const proxy = createProxy(
	createProfileExistence({
		listHandles: async () =>
			(
				await fetchPublicHandles(AbortSignal.timeout(PROFILE_LOOKUP_TIMEOUT_MS))
			).map((profile) => profile.handle),
		lookup: async (handle) =>
			(await fetchParticipant(
				handle,
				{ period: "all" },
				AbortSignal.timeout(PROFILE_LOOKUP_TIMEOUT_MS),
			)) !== null,
	}),
);

function decorate(request: NextRequest, response: NextResponse) {
	const twin = markdownTwinHref(request.nextUrl.pathname);
	if (twin) {
		response.headers.append("Vary", "Accept");
		if (twin !== "/index.md")
			response.headers.append(
				"Link",
				`<${twin}>; rel="alternate"; type="text/markdown"`,
			);
	}
	const value = consentRegionForCountry(
		request.headers.get("x-vercel-ip-country"),
		{ production: process.env.NODE_ENV === "production" },
	);
	if (request.cookies.get(CONSENT_REGION_COOKIE)?.value !== value) {
		response.cookies.set(CONSENT_REGION_COOKIE, value, {
			path: "/",
			sameSite: "lax",
			secure: process.env.NODE_ENV === "production",
		});
	}
	const geo = geoServerTiming(geoFromRequestHeaders(request.headers));
	if (geo) response.headers.append("Server-Timing", geo);
	return response;
}

/**
 * Locale routing. The whole route tree lives under app/[lang], but English
 * keeps the bare URLs it has always had — every inbound link and its
 * accumulated search equity stays valid:
 *
 * - /pricing        -> rewritten internally to /en/pricing (URL bar unchanged)
 * - /ja/pricing     -> passes through, renders Japanese
 * - /en/pricing     -> 308 to /pricing, so English has exactly one URL
 * - /Pricing        -> 308 to /pricing; every route and slug is lowercase
 *
 * Deliberately no Accept-Language redirect: locale auto-redirects hide the
 * localized pages from crawlers (which send en or nothing) and break shared
 * links. Discovery is hreflang, the sitemap, and the visible switcher.
 */
async function route(request: NextRequest, profileState: ProfileStateLookup) {
	const { pathname } = request.nextUrl;
	const canonical = canonicalPathname(pathname);
	const segments = canonical.split("/").slice(1);
	if (segments.length > 1 && segments.at(-1) === "") segments.pop();
	const [first = "", ...rest] = segments;
	const [second = "", ...tail] = rest;

	// The profile page streams from a prerendered shell, so its notFound()
	// cannot set the status. The proxy sets 404 for a missing handle.
	const rewriteToProfile = async (lang: string, handle: string) => {
		const url = request.nextUrl.clone();
		const missing = (await profileState(handle)) === "missing";
		if (!missing) {
			url.pathname = `/${lang}/user/${handle}`;
			return NextResponse.rewrite(url);
		}
		url.pathname = `/${lang}/user/${MISSING_PROFILE_SEGMENT}`;
		return NextResponse.rewrite(url, {
			status: 404,
			headers: { "X-Robots-Tag": "noindex" },
		});
	};

	const redirectTo = (target: string) => {
		const url = request.nextUrl.clone();
		url.pathname = target;
		return NextResponse.redirect(url, 308);
	};

	const routed =
		first === "en"
			? canonicalPathname(`/${rest.join("/")}`)
					.split("/")
					.slice(1)
			: segments;
	const [head = "", ...headRest] = routed;
	const [next = "", ...nextRest] = headRest;
	if (head === "user" && headRest.length === 1 && next) {
		return redirectTo(`/${next}`);
	}
	if (
		isSupportedLocale(head) &&
		next === "user" &&
		nextRest.length === 1 &&
		nextRest[0]
	) {
		return redirectTo(`/${head}/${nextRest[0]}`);
	}
	if (first === "en") {
		return redirectTo(`/${routed.join("/")}`);
	}
	if (canonical !== pathname) return redirectTo(canonical);

	const markdown = markdownRewritePath(pathname, request.headers.get("accept"));
	if (markdown) {
		const url = request.nextUrl.clone();
		url.pathname = markdown;
		return NextResponse.rewrite(url);
	}
	if (pathname.endsWith(".md")) return;

	const redirectWithoutSlash = () => {
		// NextURL retains the inbound trailing-slash flag when serialized.
		const target = new URL(request.url);
		target.pathname = pathname.slice(0, -1);
		return NextResponse.redirect(target, 308);
	};

	if (isSupportedLocale(first)) {
		const [landingSlug = ""] = tail;
		if (
			second === "land" &&
			tail.length === 1 &&
			LANDING_PAGES.has(landingSlug)
		) {
			if (pathname.endsWith("/")) return redirectWithoutSlash();
			const url = request.nextUrl.clone();
			url.pathname = `/${first}/en/land/${landingSlug}`;
			return NextResponse.rewrite(url);
		}
		if (tail.length === 0 && isProfileHandle(second)) {
			return rewriteToProfile(first, second);
		}
		return;
	}

	if (rest.length === 0 && isProfileHandle(first)) {
		return rewriteToProfile("en", first);
	}

	const url = request.nextUrl.clone();
	// Keep /land available as a profile handle. Only these child URLs use the
	// internal /<lang>/en tree; direct /en URLs still canonicalize above.
	const landingPage =
		first === "land" && rest.length === 1 && LANDING_PAGES.has(second);
	if (landingPage && pathname.endsWith("/")) return redirectWithoutSlash();
	url.pathname = landingPage ? `/en/en${pathname}` : `/en${pathname}`;
	return NextResponse.rewrite(url);
}

export const config = {
	// Skip Next internals, API routes, the two same-origin analytics proxies,
	// and anything with a file extension (feeds, llms.txt, images, favicon) —
	// those live at the root on purpose.
	//
	// `ingest` (PostHog, via next.config rewrites) and `monitoring` (Sentry's
	// tunnelRoute) are extensionless, so without naming them here they get
	// rewritten to /en/... and 404. That is silent: posthog-js still loads,
	// because /ingest/static/*.js has a dot and slips through this matcher,
	// and then every capture request dies. It cost four days of marketing
	// analytics and Sentry reporting in 2026-08. apps/web and apps/api
	// exclude both for the same reason.
	//
	// The second entry lets `<page>.md` through for the Markdown twins. It skips
	// `.well-known`, where skill files keep their case (`SKILL.md`).
	matcher: [
		"/((?!_next|api|ingest|monitoring|.*\\..*).*)",
		"/((?!_next|api|ingest|monitoring|\\.well-known).*\\.md)",
	],
};
