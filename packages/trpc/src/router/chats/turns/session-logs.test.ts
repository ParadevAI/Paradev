import { expect, test } from "bun:test";
import { verifyAgentSessionTicket } from "@superset/shared/usercontent";
import { realtimeSessionLogs } from "./session-logs";

test("a session log is archived and deleted with a delete ticket, and written with a write ticket", async () => {
	const scopes: Record<string, string | undefined> = {};
	const logs = realtimeSessionLogs({
		realtimeUrl: "https://rt.test",
		secret: "s1",
		fetch: (async (url: string, init?: RequestInit) => {
			const ticket = String(
				(init?.headers as Record<string, string>).Authorization,
			).slice("Bearer ".length);
			const method = init?.method ?? "GET";
			scopes[`${method} ${new URL(url).pathname.split("/sess")[2] ?? ""}`] = (
				await verifyAgentSessionTicket("s1", ticket)
			)?.scope;
			return method === "DELETE" || url.endsWith("/archive")
				? new Response(null, { status: 204 })
				: Response.json(
						String(url).includes("append")
							? { duplicate: false }
							: { entries: [] },
					);
		}) as typeof fetch,
	});
	await logs.deleteSessionLog("sess");
	await logs.archiveSessionLog("sess");
	await logs.sessionLog("sess").append({ stepKey: "t:0:0:0", turnId: "t" });
	expect(scopes).toEqual({
		"DELETE ": "delete",
		"POST /archive": "delete",
		"POST /append": "write",
	});
});

test("a delete the realtime service answers with 404 is a failed delete, not a done one", async () => {
	const logs = realtimeSessionLogs({
		realtimeUrl: "https://rt.test",
		secret: "s1",
		fetch: (async () => new Response(null, { status: 404 })) as never,
	});
	await expect(logs.deleteSessionLog("sess")).rejects.toThrow("404");
});
