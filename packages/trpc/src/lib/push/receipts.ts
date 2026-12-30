import { db } from "@superset/db/client";
import { pushDevices } from "@superset/db/schema";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { publishCloudWorkspaceJob } from "../../router/cloud-workspace/jobs";
import { createExpoPushSender, type PushSender } from "./expo-push";

export const PUSH_RECEIPTS_JOB_PATH = "/api/push/jobs/receipts";
/** Expo has a delivery's receipt about this long after it took the message. */
const RECEIPT_DELAY_SECONDS = 15 * 60;

export const pushReceiptsJobSchema = z.object({
	deliveries: z
		.array(z.object({ receiptId: z.string(), token: z.string() }))
		.min(1),
});

type PushReceiptsJob = z.infer<typeof pushReceiptsJobSchema>;

export async function dropTokens(tokens: string[]): Promise<void> {
	if (tokens.length === 0) return;
	await db.delete(pushDevices).where(inArray(pushDevices.token, tokens));
}

/** Apple and Google name a dead token only after the send, so ask Expo later. */
export async function checkPushReceipts(
	{ deliveries }: PushReceiptsJob,
	sender: PushSender = createExpoPushSender(),
): Promise<void> {
	const dead = await sender.deadReceipts(
		deliveries.map(({ receiptId }) => receiptId),
	);
	await dropTokens(
		deliveries
			.filter(({ receiptId }) => dead.has(receiptId))
			.map(({ token }) => token),
	);
}

export async function queueReceiptCheck(
	deliveries: PushReceiptsJob["deliveries"],
): Promise<void> {
	await publishCloudWorkspaceJob({
		path: PUSH_RECEIPTS_JOB_PATH,
		body: { deliveries },
		delaySeconds: RECEIPT_DELAY_SECONDS,
		runLocally: (body) => checkPushReceipts(body),
	});
}
