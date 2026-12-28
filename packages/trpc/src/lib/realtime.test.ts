import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { signChatsRealtimeTicket } from "@superset/shared/chats-realtime";
import {
	signAgentSessionTicket,
	signPageConnectTicket,
} from "@superset/shared/usercontent";
import { stub } from "../../test/stub";
import { env } from "../env";
import { activeRealtimeTicket } from "./realtime";

const secret = "fixture-realtime-secret";
stub(env, { REALTIME_NUDGE_SECRET: secret });
let event: { banned: boolean; createdAt: Date } | undefined;
stub(db.query.accountBanEvents, { findFirst: async () => event });

test("user tickets cannot reconnect after revocation or cross a lift", async () => {
	const userId = crypto.randomUUID();
	const exp = Math.floor(Date.now() / 1000) + 60;
	const tickets = () =>
		Promise.all([
			signChatsRealtimeTicket(secret, {
				userId,
				exp,
				channels: [`user:${userId}`],
			}),
			signPageConnectTicket(secret, {
				userId,
				exp,
				pageId: "page",
				name: "Test",
				image: null,
				organizationIds: [],
				author: true,
				writable: true,
				nonce: "nonce",
			}),
			signAgentSessionTicket(env.AGENT_SESSION_SECRET, {
				userId,
				exp,
				sessionId: "session",
				scope: "agent",
			}),
		]);
	const previous = await tickets();
	for (const token of previous)
		expect(await activeRealtimeTicket(token)).toBeTrue();
	for (const banned of [true, false]) {
		event = { banned, createdAt: new Date() };
		for (const token of previous)
			expect(await activeRealtimeTicket(token)).toBeFalse();
	}
	event = { banned: false, createdAt: new Date(Date.now() - 1000) };
	for (const token of await tickets())
		expect(await activeRealtimeTicket(token)).toBeTrue();
	expect(await activeRealtimeTicket("invalid")).toBeFalse();
});
