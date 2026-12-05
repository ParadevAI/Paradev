import { afterAll, expect, test } from "bun:test";
import { sazabiWorkerTransport } from "./sazabi-worker-transport";

const received: string[] = [];
const server = Bun.serve({
	port: 0,
	async fetch(request) {
		received.push(`${new URL(request.url).pathname} ${await request.text()}`);
		return new Response("{}");
	},
});
afterAll(() => server.stop(true));

const SENTRY_DSN = `http://key@127.0.0.1:${server.port}/1`;
const SAZABI_DSN = `http://sazabi@127.0.0.1:${server.port}/0`;

function send(sazabiDsn: string) {
	const makeTransport = sazabiWorkerTransport(SENTRY_DSN, sazabiDsn);
	if (!makeTransport) throw new Error("expected a transport");
	const transport = makeTransport({
		url: "http://127.0.0.1:1/unused",
		recordDroppedEvent: () => {},
	});
	const envelope = [
		{ event_id: "e1" },
		[[{ type: "event" }, { event_id: "e1", message: "marker" }]],
	] as unknown as Parameters<typeof transport.send>[0];
	return transport.send(envelope).then(() => transport.flush(1000));
}

test("keeps the SDK's own transport when either DSN is unset", () => {
	expect(sazabiWorkerTransport(SENTRY_DSN, undefined)).toBeUndefined();
	expect(sazabiWorkerTransport(SENTRY_DSN, "")).toBeUndefined();
	expect(sazabiWorkerTransport(undefined, SAZABI_DSN)).toBeUndefined();
});

test("sends each envelope to the Sentry DSN and the Sazabi DSN", async () => {
	received.length = 0;
	await send(SAZABI_DSN);
	expect(received.map((line) => line.split(" ")[0]).sort()).toEqual([
		"/api/0/envelope/",
		"/api/1/envelope/",
	]);
	expect(received.every((line) => line.includes('"marker"'))).toBe(true);
});

test("still delivers to Sentry when Sazabi refuses the connection", async () => {
	received.length = 0;
	expect(await send("http://sazabi@127.0.0.1:1/0")).toBe(true);
	expect(received.map((line) => line.split(" ")[0])).toEqual([
		"/api/1/envelope/",
	]);
});
