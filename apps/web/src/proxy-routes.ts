const authPageRoutes = ["/sign-in", "/sign-up"] as const;

const otherPublicRoutes = [
	"/auth/desktop",
	"/auth/integration-connect",
	"/auth/suspended",
	"/api/auth/desktop",
	"/accept-invitation",
	"/cli/auth/code",
	// Deep link passthroughs: they render nothing but a bounce into the desktop
	// app, so a sign-in wall only strands the recipient of a shared link.
	"/tasks",
	"/automations",
	"/workspaces",
	"/plugins",
	"/environments",
	"/page",
	"/robots.txt",
	"/.well-known/apple-app-site-association",
	"/.well-known/assetlinks.json",
] as const;

const publicRoutes = [...authPageRoutes, ...otherPublicRoutes] as const;

/** A thread's address, a deep link passthrough too; the rest of `/chats` is not public. */
const threadRoute = /^\/chats\/[^/]+\/threads\/[^/]+$/;

/** Routes only visible to signed-in company accounts (STAFF_EMAIL_DOMAINS). */
const internalRoutes = ["/design"] as const;

function matchesRouteOrChild(pathname: string, route: string): boolean {
	return pathname === route || pathname.startsWith(`${route}/`);
}

export function isPublicRoute(pathname: string): boolean {
	return (
		threadRoute.test(pathname) ||
		publicRoutes.some((route) => matchesRouteOrChild(pathname, route))
	);
}

export function isAuthPageRoute(pathname: string): boolean {
	return authPageRoutes.some((route) => matchesRouteOrChild(pathname, route));
}

/** Resolve before checking: URL parsing drops tabs and newlines, so `/\t/host` is another origin. */
export function safeRedirectUrl(
	redirect: string | null,
	origin: string,
): URL | null {
	if (!redirect?.startsWith("/")) return null;
	let url: URL;
	try {
		url = new URL(redirect, origin);
	} catch {
		return null;
	}
	if (url.origin !== origin || isAuthPageRoute(url.pathname)) return null;
	return url;
}

/** An absolute URL on exactly the admin origin: no other host, port, scheme or userinfo. */
export function adminReturnUrl(
	redirect: string | null,
	adminUrl: string | undefined,
): URL | null {
	if (!redirect || !adminUrl) return null;
	let url: URL;
	let admin: URL;
	try {
		url = new URL(redirect);
		admin = new URL(adminUrl);
	} catch {
		return null;
	}
	const web = admin.protocol === "https:" || admin.protocol === "http:";
	const sameOrigin = web && url.origin === admin.origin;
	return sameOrigin && !url.username && !url.password ? url : null;
}

export function isAgentsRoute(pathname: string): boolean {
	return matchesRouteOrChild(pathname, "/agents");
}

export function agentsRewriteUrl(url: URL, agentsUrl: string): URL {
	return new URL(`${url.pathname}${url.search}`, agentsUrl);
}

export function isInternalRoute(pathname: string): boolean {
	return internalRoutes.some((route) => matchesRouteOrChild(pathname, route));
}
