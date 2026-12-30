import { z } from "zod";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push";
const SEND_BATCH = 100;
const RECEIPT_BATCH = 1000;

export interface PushMessage {
	to: string;
	title: string;
	body: string;
	data: object;
	/** A later message with the same key takes the place of an earlier one. */
	replaceKey: string;
}

export type PushResult =
	| { status: "ok"; receiptId: string }
	| { status: "dead" }
	| { status: "error"; error: string };

export interface PushSender {
	/** One result per message, in order. */
	send(messages: PushMessage[]): Promise<PushResult[]>;
	/** Which of these deliveries failed because the phone no longer takes them. */
	deadReceipts(receiptIds: string[]): Promise<Set<string>>;
}

const outcomeSchema = z.object({
	status: z.enum(["ok", "error"]),
	id: z.string().optional(),
	message: z.string().optional(),
	details: z.object({ error: z.string().optional() }).loose().optional(),
});
const sendResponseSchema = z.object({ data: z.array(outcomeSchema) });
const receiptsResponseSchema = z.object({
	data: z.record(z.string(), outcomeSchema),
});

const DEAD = "DeviceNotRegistered";

function chunks<T>(items: T[], size: number): T[][] {
	return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
		items.slice(index * size, (index + 1) * size),
	);
}

export function createExpoPushSender(post: typeof fetch = fetch): PushSender {
	const call = async (path: string, body: unknown) => {
		const response = await post(`${EXPO_PUSH_URL}/${path}`, {
			method: "POST",
			headers: {
				accept: "application/json",
				"content-type": "application/json",
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) throw new Error(`expo push ${path}: ${response.status}`);
		return response.json();
	};

	return {
		async send(messages) {
			const results: PushResult[] = [];
			for (const batch of chunks(messages, SEND_BATCH)) {
				const { data } = sendResponseSchema.parse(
					await call(
						"send",
						batch.map(({ replaceKey, ...message }) => ({
							...message,
							sound: "default",
							priority: "high",
							collapseId: replaceKey,
							tag: replaceKey,
						})),
					),
				);
				for (const [index] of batch.entries()) {
					const ticket = data[index];
					if (ticket?.status === "ok" && ticket.id) {
						results.push({ status: "ok", receiptId: ticket.id });
					} else if (ticket?.details?.error === DEAD) {
						results.push({ status: "dead" });
					} else {
						results.push({
							status: "error",
							error: ticket?.details?.error ?? "no ticket",
						});
					}
				}
			}
			return results;
		},

		async deadReceipts(receiptIds) {
			const dead = new Set<string>();
			for (const ids of chunks(receiptIds, RECEIPT_BATCH)) {
				const { data } = receiptsResponseSchema.parse(
					await call("getReceipts", { ids }),
				);
				for (const [id, receipt] of Object.entries(data)) {
					if (receipt.status === "ok") continue;
					if (receipt.details?.error === DEAD) dead.add(id);
					else {
						console.error("[push] delivery failed", {
							error: receipt.details?.error ?? "unknown",
						});
					}
				}
			}
			return dead;
		},
	};
}
