import { waitUntil } from "@vercel/functions";
import type { Flags } from "../loop-outside";

/** How long an answer is used before it is read again. */
const FRESH_MS = 5 * 60_000;

type Enabled = Awaited<ReturnType<Flags["isFeatureEnabled"]>>;

/**
 * Flags kept in this process, so only the first question about a flag waits
 * for PostHog: an old answer is given at once and read again in the
 * background. A read that fails answers undefined, as PostHog does, and is
 * tried again at the next question.
 */
export function rememberedFlags(
	flags: Flags,
	now: () => number = Date.now,
): Flags {
	const answers = new Map<string, { enabled: Enabled; readAt: number }>();
	const reads = new Map<string, Promise<Enabled>>();
	return {
		isFeatureEnabled(flag, distinctId, options) {
			const key = `${flag}:${distinctId}`;
			const read = () => {
				const pending = reads.get(key);
				if (pending) return pending;
				const started = flags
					.isFeatureEnabled(flag, distinctId, options)
					.catch(() => undefined)
					.then((enabled) => {
						answers.set(key, { enabled, readAt: now() });
						reads.delete(key);
						return enabled;
					});
				reads.set(key, started);
				return started;
			};
			const known = answers.get(key);
			if (!known) return read();
			if (known.enabled === undefined || now() - known.readAt >= FRESH_MS)
				waitUntil(read());
			return Promise.resolve(known.enabled);
		},
	};
}
