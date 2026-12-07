"use server";

import { randomBytes } from "node:crypto";
import { auth } from "@superset/auth/server";
import { db } from "@superset/db/client";
import { sessions } from "@superset/db/schema/auth";
import { headers } from "next/headers";
import {
	completeDesktopSignIn,
	type DesktopHandOff,
} from "../../utils/completeDesktopSignIn";
import {
	claimDesktopAuthBinding,
	clearDesktopAuthBinding,
	hasDesktopAuthBinding,
} from "../../utils/desktopAuthBindingCookie";
import type { DesktopSignInParams } from "../../utils/desktopSignInRequest";

export async function finishDesktopSignIn(
	params: DesktopSignInParams,
	expectedUserId: string,
): Promise<DesktopHandOff | null> {
	const headersObj = await headers();
	return completeDesktopSignIn(params, expectedUserId, {
		getSession: async () => {
			try {
				const session = await auth.api.getSession({ headers: headersObj });
				return session
					? {
							userId: session.user.id,
							activeOrganizationId: session.session.activeOrganizationId,
						}
					: null;
			} catch (error) {
				console.error("Failed to get session for desktop auth:", error);
				return null;
			}
		},
		hasBinding: hasDesktopAuthBinding,
		claim: claimDesktopAuthBinding,
		createSession: async (input) => {
			// Desktop and web need independent sessions with separate activeOrganizationId
			await db.insert(sessions).values({
				...input,
				ipAddress:
					headersObj.get("x-forwarded-for")?.split(",")[0] ||
					headersObj.get("x-real-ip") ||
					undefined,
				userAgent: headersObj.get("user-agent") || "Paradev Desktop App",
				updatedAt: new Date(),
			});
		},
		clearBinding: clearDesktopAuthBinding,
		createToken: () => randomBytes(32).toString("base64url"),
		now: Date.now,
	});
}
