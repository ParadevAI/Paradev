import { db } from "@superset/db/client";
import { accountBanEvents } from "@superset/db/schema/auth";
import { ACCOUNT_SUSPENDED } from "@superset/shared/constants";
import type { DBAdapterInstance, GenericEndpointContext } from "better-auth";
import { APIError, getOAuthState } from "better-auth/api";
import { symmetricDecodeJWT, symmetricEncodeJWT } from "better-auth/crypto";
import { desc, eq } from "drizzle-orm";

export async function latestBanEvent(userId: string) {
	return db.query.accountBanEvents.findFirst({
		columns: { id: true, banned: true, createdAt: true },
		where: eq(accountBanEvents.userId, userId),
		orderBy: desc(accountBanEvents.id),
	});
}

type Lookup = typeof latestBanEvent;

export async function accountTokenClaims(
	userId: string,
	lookup: Lookup = latestBanEvent,
) {
	const event = await lookup(userId);
	if (event?.banned) throw new APIError("FORBIDDEN");
	return event ? { accessVersion: event.id } : {};
}

export async function acceptsUserToken(
	payload: { sub: string; accessVersion?: unknown },
	lookup: Lookup = latestBanEvent,
) {
	const event = await lookup(payload.sub);
	return !event || (!event.banned && payload.accessVersion === event.id);
}

export function userInfoGuard(lookup: Lookup = latestBanEvent) {
	return async ({
		user,
		jwt,
	}: {
		user: { id: string };
		jwt: Record<string, unknown>;
	}) => {
		if (
			!(await acceptsUserToken(
				{ sub: user.id, accessVersion: jwt.accessVersion },
				lookup,
			))
		) {
			throw new APIError("UNAUTHORIZED");
		}
		return {};
	};
}

export async function acceptsCredential(
	userId: string,
	createdAt: Date | null,
	lookup: Lookup = latestBanEvent,
) {
	const event = await lookup(userId);
	return (
		!event || (!event.banned && !!createdAt && createdAt > event.createdAt)
	);
}

export const accountSessionOptions = {
	storeSessionInDatabase: true,
	cookieCache: { enabled: false },
};

const noticeSalt = "paradev-account-suspension-notice";

export async function readSuspensionNotice(notice: string, secret: string) {
	const payload = await symmetricDecodeJWT<{ callbackURL: string }>(
		notice,
		secret,
		noticeSalt,
	);
	return typeof payload?.callbackURL === "string" ? payload.callbackURL : null;
}

export function sessionCreationGuard(
	webUrl: string,
	lookup: Lookup = latestBanEvent,
) {
	return async (
		{ userId }: { userId: string },
		ctx: GenericEndpointContext | null,
	) => {
		if (!(await lookup(userId))?.banned) return;
		if (ctx?.path.startsWith("/callback/")) {
			const state = await getOAuthState();
			if (state) {
				// A callback's public error parameter can be supplied by the browser.
				// Only a verified sign-in may produce a suspension notice.
				const notice = await symmetricEncodeJWT(
					{ callbackURL: state.callbackURL },
					ctx.context.secret,
					noticeSalt,
					300,
				);
				const url = new URL("/auth/suspended", webUrl);
				url.searchParams.set("notice", notice);
				throw ctx.redirect(url.href);
			}
		}
		if (ctx?.path === "/sign-in/email" || ctx?.path === "/sign-in/social") {
			throw APIError.from("FORBIDDEN", {
				code: ACCOUNT_SUSPENDED,
				message: "Your account has been suspended.",
			});
		}
		throw new APIError("FORBIDDEN");
	};
}

const credentialModels = new Set([
	"session",
	"apikey",
	"oauthRefreshToken",
	"oauthAccessToken",
]);

// API keys can short-circuit get-session before customSession runs. Check
// credentials where Better Auth reads them, including reads by its own routes.
export function guardCredentials(
	adapter: DBAdapterInstance,
	lookup: Lookup = latestBanEvent,
): DBAdapterInstance {
	return (options) => {
		const base = adapter(options);
		return {
			...base,
			async findOne<T>(input: Parameters<typeof base.findOne>[0]) {
				const row = await base.findOne<T>(input);
				if (!row || !credentialModels.has(input.model)) return row;
				const credential = row as {
					userId?: string;
					referenceId?: string;
					createdAt?: Date;
				};
				const userId =
					input.model === "apikey" ? credential.referenceId : credential.userId;
				if (!userId) return row;
				const allowed = await acceptsCredential(
					userId,
					credential.createdAt ?? null,
					lookup,
				);
				return allowed ? row : null;
			},
		};
	};
}
