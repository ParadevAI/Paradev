import { FEATURE_FLAGS } from "@superset/shared/constants";
import { TRPCError } from "@trpc/server";
import { waitUntil } from "@vercel/functions";
import { posthog } from "../../../../lib/analytics";
import { personProcedure } from "../../../../trpc";

const FRESH_MS = 60_000;
const KEPT_MS = 10 * 60_000;

interface Person {
	id: string;
	email: string;
}

const answers = new Map<string, { enabled: boolean; at: number }>();
const asking = new Map<string, Promise<boolean | undefined>>();

/** PostHog's answer, kept as of `now`; undefined when it could not be reached. Calls made together share one request. */
function ask(person: Person, now: number): Promise<boolean | undefined> {
	const current = asking.get(person.id);
	if (current) return current;
	const request = posthog
		.isFeatureEnabled(FEATURE_FLAGS.CHANNELS, person.id, {
			personProperties: { email: person.email.toLowerCase() },
			sendFeatureFlagEvents: false,
		})
		.catch((error: unknown) => {
			console.error("[chats] the chats flag could not be read:", error);
			return undefined;
		})
		.then((enabled) => {
			if (asking.get(person.id) !== request) return enabled;
			asking.delete(person.id);
			if (enabled !== undefined) answers.set(person.id, { enabled, at: now });
			return enabled;
		});
	asking.set(person.id, request);
	return request;
}

/**
 * Whether chats and Devs are on for the person, as the desktop app decides
 * it. Every chat call asks, so an answer is kept: after a minute it is still
 * returned while a new one is fetched, and after ten it is dropped. With no
 * answer kept the call waits, and fails closed when PostHog cannot be reached.
 */
export async function isChatsEnabled(
	person: Person,
	now = Date.now(),
): Promise<boolean> {
	const kept = answers.get(person.id);
	if (!kept || now - kept.at >= KEPT_MS) {
		return (await ask(person, now)) ?? false;
	}
	if (now - kept.at >= FRESH_MS) waitUntil(ask(person, now));
	return kept.enabled;
}

export function forgetChatsFlagAnswers() {
	answers.clear();
	asking.clear();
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
