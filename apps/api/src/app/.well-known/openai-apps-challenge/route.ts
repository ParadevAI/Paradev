import { CANONICAL_URLS } from "@superset/shared/app-identity";
import { getRequestOrigin } from "@/lib/oauth-metadata";

const publicChallenge = "2wDn_3m1LvMnj75Eqhx2tIbGrqNTucUTawldMrcseIE";

export function GET(request: Request): Response {
	if (getRequestOrigin(request) !== new URL(CANONICAL_URLS.MCP).origin) {
		return new Response(null, { status: 404 });
	}

	return new Response(publicChallenge, {
		headers: {
			"Content-Type": "text/plain; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}
