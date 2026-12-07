import { FEATURE_FLAGS } from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import { posthog } from "../../../../lib/analytics";
import { personProcedure } from "../../../../trpc";

const FRESH_MS = 60_000;

const answers = new Map<string, { enabled: boolean; at: number }>();

/**
 * Whether chats and Devs are on for the person, as the desktop app decides
 * it. Fails closed: PostHog answers undefined when it cannot be reached. An
 * answer is kept for a minute, since every chat call asks.
 */
export async function isChatsEnabled(
	person: { id: string; email: string },
	now = Date.now(),
): Promise<boolean> {
	const kept = answers.get(person.id);
	if (kept && now - kept.at < FRESH_MS) return kept.enabled;
	const enabled =
		(await posthog
			.isFeatureEnabled(FEATURE_FLAGS.CHANNELS, person.id, {
				personProperties: { email: person.email.toLowerCase() },
				sendFeatureFlagEvents: false,
			})
			.catch(() => undefined)) === true;
	answers.set(person.id, { enabled, at: now });
	return enabled;
}

export function forgetChatsFlagAnswers() {
	answers.clear();
}

/** A signed-in person who has chats and Devs turned on. */
export const chatsProcedure = personProcedure.use(async ({ ctx, next }) => {
	const { id, email } = ctx.session.user;
	if (!(await isChatsEnabled({ id, email }))) {
		throw new TRPCError({
			code: "FORBIDDEN",
			message: "Chats are not enabled for this account.",
		});
	}
	return next();
});
