import type { SessionClientOptions } from "@superset/chat/client";
import { readTiming } from "@/lib/trpc/utils/timedFetch";

type Wait = NonNullable<SessionClientOptions["wait"]>;

/** Logs each timer that ran out: a timeout or a backoff the chat really waited for. */
export function timedWait(owner: string): Wait {
	return (callback, delayMs) => {
		const timer = setTimeout(() => {
			readTiming.log?.(`wait over ${owner} ms=${delayMs}`);
			callback();
		}, delayMs);
		return () => clearTimeout(timer);
	};
}
