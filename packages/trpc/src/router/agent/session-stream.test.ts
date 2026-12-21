import { expect, test } from "bun:test";
import { verifyAgentSessionTicket } from "@superset/shared/usercontent";
import { sessionStreamTicket } from "./session-stream";

const SECRET = "session-stream-test-secret-00000000000000";

test("an agent session's stream ticket is an agent ticket for that session, not a read ticket", async () => {
	const sessionId = crypto.randomUUID();
	const now = Date.UTC(2026, 11, 21, 12);
	const stream = await sessionStreamTicket(
		{ sessionId, userId: "person-1" },
		{ secret: SECRET, realtimeUrl: "https://realtime.test", now },
	);
	expect(stream).toMatchObject({
		url: `https://realtime.test/v2/agent-runtime/sessions/${sessionId}/stream`,
		baseUrl: "https://realtime.test/v2/agent-runtime",
		expiresInSeconds: 900,
	});
	expect(await verifyAgentSessionTicket(SECRET, stream.ticket, now)).toEqual({
		sessionId,
		scope: "agent",
		userId: "person-1",
		exp: now / 1000 + 900,
	});
});
