import {
	ORGANIZATION_HEADER,
	TELEMETRY_HEADER,
} from "@superset/shared/constants";
import { parseOriginList } from "@superset/shared/origin-list";
import { withOwnDomainTwins } from "@superset/shared/own-domains";
import { getTrustedVercelPreviewOrigins } from "@superset/shared/vercel-preview-origins";
import { type NextRequest, NextResponse } from "next/server";

import { env } from "./env";

const desktopDevPort = process.env.DESKTOP_VITE_PORT || "5173";
const desktopDevOrigins =
	process.env.NODE_ENV === "development"
		? [
				`http://localhost:${desktopDevPort}`,
				`http://127.0.0.1:${desktopDevPort}`,
			]
		: [];

function getCredentialedOrigins(deploymentOrigin: string) {
	return [
		...withOwnDomainTwins([
			env.NEXT_PUBLIC_WEB_URL,
			env.NEXT_PUBLIC_ADMIN_URL,
			env.NEXT_PUBLIC_DESKTOP_URL,
		]),
		...parseOriginList(env.MOBILE_WEB_ORIGINS),
		...getTrustedVercelPreviewOrigins(deploymentOrigin).filter(
			(origin) => !isMarketingPreview(origin),
		),
		...desktopDevOrigins,
	];
}

// Marketing reads only public procedures from the browser, so it gets no cookies.
function getPublicOrigins(deploymentOrigin: string) {
	return [
		...withOwnDomainTwins([env.NEXT_PUBLIC_MARKETING_URL]),
		...getTrustedVercelPreviewOrigins(deploymentOrigin).filter(
			isMarketingPreview,
		),
	];
}

function isMarketingPreview(origin: string) {
	return origin.startsWith("https://marketing-");
}

function getCorsHeaders(
	origin: string | null,
	deploymentOrigin: string,
): Record<string, string> {
	const credentialed =
		!!origin && getCredentialedOrigins(deploymentOrigin).includes(origin);
	const isAllowed =
		credentialed ||
		(!!origin && getPublicOrigins(deploymentOrigin).includes(origin));
	return {
		"Access-Control-Allow-Origin": isAllowed && origin ? origin : "",
		"Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
		// The desktop sends ORGANIZATION_HEADER per window; without it in the
		// preflight allow list every scoped request dies before reaching tRPC.
		"Access-Control-Allow-Headers": `Content-Type, Authorization, x-trpc-source, trpc-accept, x-superset-client, ${ORGANIZATION_HEADER}, ${TELEMETRY_HEADER}`,
		"Access-Control-Expose-Headers": "ETag",
		...(credentialed && { "Access-Control-Allow-Credentials": "true" }),
	};
}

export default function proxy(req: NextRequest) {
	const origin = req.headers.get("origin");
	const corsHeaders = getCorsHeaders(origin, req.nextUrl.origin);

	// Handle preflight
	if (req.method === "OPTIONS") {
		return new NextResponse(null, { status: 204, headers: corsHeaders });
	}

	// Add CORS headers to all responses
	const response = NextResponse.next();
	for (const [key, value] of Object.entries(corsHeaders)) {
		response.headers.set(key, value);
	}
	return response;
}

export const config = {
	matcher: [
		"/api/trpc/(.*)",
		"/api/auth/((?!jwks$|oauth2/token$).*)",
		"/api/desktop/version",
		"/api/mobile/version",
		"/api/proxy/linear-image",
	],
};
