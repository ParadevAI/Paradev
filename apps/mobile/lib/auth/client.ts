import { expoClient } from "@better-auth/expo/client";
import type { auth } from "@superset/auth/server";
import { createSessionJwtCache } from "@superset/shared/session-jwt";
import {
	customSessionClient,
	jwtClient,
	oneTimeTokenClient,
	organizationClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { env } from "../env";
import { transportFetch } from "../errors";
import { sessionKeyFromCookie } from "./sessionKey";

const sessionJwts = createSessionJwtCache({
	mint: async (key) => {
		const result = await authClient.token();
		const token = result.data?.token;
		if (!token || (await sessionKey()) !== key) {
			throw new Error("Not signed in: no JWT available for host access");
		}
		return token;
	},
	// A phone that regains its connection must not wait to reach its hosts.
	retryMaxMs: 0,
});

async function sessionKey(): Promise<string | null> {
	return sessionKeyFromCookie(await authClient.getCookie());
}

/** The JWT cached for the signed-in session, fresh or not. */
export async function getJwt(cookie?: string): Promise<string | null> {
	return sessionJwts.peek(
		sessionKeyFromCookie(cookie ?? (await authClient.getCookie())),
	);
}

export async function getFreshJwt(options?: {
	forceRefresh?: boolean;
}): Promise<string> {
	const key = await sessionKey();
	if (!key) throw new Error("Not signed in: no JWT available for host access");
	return sessionJwts.get(key, options);
}

export const authClient = createAuthClient({
	baseURL: env.EXPO_PUBLIC_API_URL,
	plugins: [
		expoClient({
			scheme: "superset",
			storagePrefix: "superset",
			storage: SecureStore,
		}),
		organizationClient({
			teams: { enabled: true },
			schema: {
				team: {
					additionalFields: {
						slug: { type: "string", input: true, required: true },
					},
				},
			},
		}),
		customSessionClient<typeof auth>(),
		jwtClient(),
		// Dev/e2e-only, mirroring the server plugin (packages/auth/src/server.ts) —
		// only a cloud sandbox or an e2e build ever has a token to redeem with it.
		...(__DEV__ || env.EXPO_PUBLIC_E2E === "1" ? [oneTimeTokenClient()] : []),
	],
	fetchOptions: {
		// So a dropped connection during sign-in is classifiable rather than
		// an opaque Expo exception string on the screen.
		customFetchImpl: transportFetch,
		onResponse: async (context) => {
			const token = context.response.headers.get("set-auth-jwt");
			const sentAs = sessionKeyFromCookie(
				context.request.headers.get("cookie"),
			);
			if (token && sentAs && sentAs === (await sessionKey())) {
				sessionJwts.store(sentAs, token);
			}
		},
	},
});

export const { signIn, signUp, useSession } = authClient;

export const signOut = (async (
	...args: Parameters<typeof authClient.signOut>
) => {
	try {
		return await authClient.signOut(...args);
	} finally {
		sessionJwts.clear();
	}
}) as typeof authClient.signOut;
