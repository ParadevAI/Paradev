import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { patientFetch } from "./network";

const dropped = (code: string) =>
	Object.assign(new TypeError("fetch failed"), { cause: { code } });

test("a dropped network is retried until it returns, and only where resending is safe", async () => {
	let clock = 0;
	const waits: number[] = [];
	const outcomes: (Response | Error)[] = [];
	const fetch = patientFetch({
		base: async () => {
			const next = outcomes.shift();
			if (next instanceof Error) throw next;
			return next ?? new Response("ok");
		},
		patienceMs: 60_000,
		sleep: async (ms) => {
			waits.push(ms);
			clock += ms;
		},
		now: () => clock,
	});
	const url = "https://sandbox.example/v1/cmd";

	outcomes.push(
		dropped("ENOTFOUND"),
		dropped("ECONNRESET"),
		dropped("UND_ERR_CONNECT_TIMEOUT"),
	);
	expect(await (await fetch(url)).text()).toBe("ok");
	expect(waits).toEqual([1000, 2000, 4000]);

	outcomes.push(new Response("boom", { status: 500 }));
	expect((await fetch(url, { method: "POST" })).status).toBe(500);

	const unrepeatable = { method: "POST", retry: { retries: 0 } } as RequestInit;
	outcomes.push(dropped("ECONNRESET"));
	await expect(fetch(url, unrepeatable)).rejects.toThrow("fetch failed");
	outcomes.push(dropped("ECONNREFUSED"));
	expect((await fetch(url, unrepeatable)).ok).toBe(true);

	waits.length = 0;
	outcomes.push(...Array.from({ length: 10 }, () => dropped("ENETUNREACH")));
	await expect(fetch(url)).rejects.toThrow("fetch failed");
	expect(waits).toEqual([1000, 2000, 4000, 8000, 16_000]);
});

test("requests go through the SDK's undici, so the SDK's dispatcher is used", async () => {
	const undici = createRequire(
		createRequire(import.meta.url).resolve("@vercel/sandbox"),
	)("undici/index.js");
	const agent = new undici.MockAgent();
	agent.disableNetConnect();
	agent
		.get("https://sandbox.test")
		.intercept({ path: "/v1/cmd" })
		.reply(200, "from the dispatcher");
	const response = await patientFetch()("https://sandbox.test/v1/cmd", {
		dispatcher: new undici.Dispatcher1Wrapper(agent),
	} as RequestInit);
	expect(await response.text()).toBe("from the dispatcher");
});
