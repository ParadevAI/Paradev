"use server";

import { auth } from "@superset/auth/server";
import { db } from "@superset/db/client";
import { sessions } from "@superset/db/schema/auth";
import { headers } from "next/headers";
import {
	claimDesktopAuthBinding,
	clearDesktopAuthBinding,
	hasDesktopAuthBinding,
} from "../../utils/desktopAuthBindingCookie";
import {
	type DesktopSignInParams,
	parseDesktopSignInRequest,
} from "../../utils/desktopSignInRequest";

export interface DesktopHandOff {
	url: string;
	localCallbackUrl?: string;
}

export async function finishDesktopSignIn(
	params: DesktopSignInParams,
	expectedUserId: string,
): Promise<DesktopHandOff | null> {
	const request = parseDesktopSignInRequest(params);
	if (!request) return null;

	const headersObj = await headers();
	let session: Awaited<ReturnType<typeof auth.api.getSession>> | null = null;
	try {
		session = await auth.api.getSession({ headers: headersObj });
	} catch (error) {
		console.error("Failed to get session for desktop auth:", error);
		return null;
	}
	if (!session || session.user.id !== expectedUserId) return null;
	if (!(await hasDesktopAuthBinding(request.binding))) return null;

	const claim = await claimDesktopAuthBinding(request.binding);
	if (!claim) return null;

	// Desktop and web need independent sessions with separate activeOrganizationId
	const userAgent = headersObj.get("user-agent") || "Paradev Desktop App";
	const ipAddress =
		headersObj.get("x-forwarded-for")?.split(",")[0] ||
		headersObj.get("x-real-ip") ||
		undefined;

	const crypto = await import("node:crypto");
	const token = crypto.randomBytes(32).toString("base64url");
	const now = new Date();
	const expiresAt = new Date(Date.now() + 60 * 60 * 24 * 30 * 1000);

	try {
		await db.insert(sessions).values({
			token,
			userId: session.user.id,
			expiresAt,
			ipAddress,
			userAgent,
			activeOrganizationId: session.session.activeOrganizationId,
			updatedAt: now,
		});
	} catch (error) {
		await claim.release();
		throw error;
	}
	await clearDesktopAuthBinding(request.binding);

	const { state, protocol } = request.binding;
	const url = `${protocol}://auth/callback?token=${encodeURIComponent(token)}&expiresAt=${encodeURIComponent(expiresAt.toISOString())}&state=${encodeURIComponent(state)}`;
	const localCallbackUrl = request.localCallbackUrl;
	if (!localCallbackUrl) return { url };
	localCallbackUrl.searchParams.set("token", token);
	localCallbackUrl.searchParams.set("expiresAt", expiresAt.toISOString());
	localCallbackUrl.searchParams.set("state", state);
	return { url, localCallbackUrl: localCallbackUrl.toString() };
}
