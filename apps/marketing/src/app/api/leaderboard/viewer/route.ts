import { auth } from "@superset/auth/server";
import { getViewerProfile } from "@superset/trpc/leaderboard-queries";
import type { ViewerProfile } from "@superset/trpc/leaderboard-types";
import { connection, NextResponse } from "next/server";
import { viewerForSession } from "./utils/viewerForSession";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
	await connection();
	let viewer: ViewerProfile | null = null;
	try {
		const session = await auth.api.getSession({ headers: request.headers });
		viewer = await viewerForSession(session, getViewerProfile);
	} catch (error) {
		console.error("[marketing/leaderboard/viewer] lookup failed:", error);
	}
	return NextResponse.json(viewer, { headers: NO_STORE });
}
