import { FEATURE_FLAGS } from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import { posthog } from "../../../../lib/analytics";
import { debugProcedure, personProcedure } from "../../../../trpc";

const FRESH_MS = 60_000;

const answers = new Map<string, { enabled: boolean; at: number }>();

/**
 * Whether chats and Devs are on for the person, as the desktop app decides
 * it. An answer is kept for a minute, since every chat call asks. Fails
 * closed when PostHog cannot be reached, and asks again on the next call.
 */
export async function isChatsEnabled(
	person: { id: string; email: string },
	now = Date.now(),
): Promise<boolean> {
	const kept = answers.get(person.id);
	if (kept && now - kept.at < FRESH_MS) return kept.enabled;
	const enabled = await posthog
		.isFeatureEnabled(FEATURE_FLAGS.CHANNELS, person.id, {
			personProperties: { email: person.email.toLowerCase() },
			sendFeatureFlagEvents: false,
		})
		.catch((error: unknown) => {
			console.error("[chats] the chats flag could not be read:", error);
			return undefined;
		});
	if (enabled === undefined) return false;
	answers.set(person.id, { enabled, at: now });
	return enabled;
}

export function forgetChatsFlagAnswers() {
	answers.clear();
}

async function assertChatsEnabled(person: { id: string; email: string }) {
	if (!(await isChatsEnabled(person))) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Chats are not enabled for this account.",
		});
	}
}

/** A signed-in person who has chats and Devs turned on. */
export const chatsProcedure = personProcedure.use(async ({ ctx, next }) => {
	await assertChatsEnabled(ctx.session.user);
	return next();
});

/** A chats debug view: chats on for the person, and the debug view on for the organization. */
export const chatsDebugProcedure = debugProcedure.use(async ({ ctx, next }) => {
	await assertChatsEnabled(ctx.session.user);
	return next();
});
