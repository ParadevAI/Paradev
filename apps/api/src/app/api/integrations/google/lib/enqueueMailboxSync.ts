import { Client } from "@upstash/qstash";
import { env } from "@/env";

const qstash = new Client({ token: env.QSTASH_TOKEN, baseUrl: env.QSTASH_URL });

export const SYNC_MAILBOX_PATH = "/api/integrations/google/jobs/sync-mailbox";

const DELAY_SECONDS = 60;

/** Throws when nothing was queued, so the caller's sender retries instead. */
export async function enqueueMailboxSync(connectionId: string): Promise<void> {
	const url = `${env.NEXT_PUBLIC_API_URL}${SYNC_MAILBOX_PATH}`;
	const body = { connectionId };
	if (env.NODE_ENV === "development") {
		setTimeout(() => {
			fetch(url, { method: "POST", body: JSON.stringify(body) }).catch(
				(error) => console.error("[google] dev mailbox sync failed:", error),
			);
		}, DELAY_SECONDS * 1000);
		return;
	}
	const minute = Math.floor(Date.now() / 60_000);
	await qstash.publishJSON({
		url,
		body,
		delay: DELAY_SECONDS,
		retries: 3,
		// Every push during a backlog asks for this; one run a minute is enough.
		deduplicationId: `gmail-sync_${connectionId}_${minute}`,
	});
}
