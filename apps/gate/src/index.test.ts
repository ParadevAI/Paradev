/// <reference types="bun" />
import { afterEach, describe, expect, test } from "bun:test";
import { signSandboxGateTicket } from "@superset/shared/sandbox/gate";
import gate from "./index";

const SECRET = "a-shared-secret-that-is-at-least-thirty-two-bytes";
const ENV = {
	SANDBOX_GATE_SECRET: SECRET,
	NEXT_PUBLIC_API_URL: "https://api.test",
};
const API = "https://api.test/api/cloud-workspaces/gate-address";
const realFetch = globalThis.fetch;

function serve(answers: Record<string, number | { target: string }>) {
	const asked: string[] = [];
	globalThis.fetch = (async (input: Request | URL | string) => {
		const url = new URL(input instanceof Request ? input.url : input);
		const key = url.href === API ? API : url.origin;
		asked.push(key);
		const answer = answers[key];
		return typeof answer === "number"
			? new Response(null, { status: answer })
			: Response.json(answer ?? {});
	}) as typeof fetch;
	return asked;
}

const call = async (method: string, target?: string) => {
	const token = await signSandboxGateTicket(SECRET, {
		workspaceId: "ws-1",
		port: 4879,
		userId: "user-1",
		exp: Math.floor(Date.now() / 1000) + 60,
		...(target && { target }),
	});
	const request = new Request("https://gate.test/trpc/health.check", {
		method,
		headers: { authorization: `Bearer ${token}` },
		...(method === "POST" && { body: "{}" }),
	});
	return gate.fetch(request as never, ENV as never);
};

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("gate", () => {
	test("a ticket without a target is forwarded to the address the API gives, and a box still being made answers 425", async () => {
		const asked = serve({
			[API]: { target: "https://new.test" },
			"https://new.test": 200,
		});
		expect((await call("GET")).status).toBe(200);
		expect(asked).toEqual([API, "https://new.test"]);
		serve({ [API]: 425 });
		expect((await call("GET")).status).toBe(425);
	});

	test("a GET the old address answers 410 is replayed at the new one, and a 502 from an asleep box becomes 410", async () => {
		const asked = serve({
			"https://old.test": 410,
			[API]: { target: "https://new.test" },
			"https://new.test": 200,
		});
		expect((await call("GET", "https://old.test")).status).toBe(200);
		expect(asked).toEqual(["https://old.test", API, "https://new.test"]);
		serve({ "https://old.test": 502, [API]: 410 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
	});

	test("the upstream answer stands when the API does not know the workspace or refuses", async () => {
		serve({ "https://old.test": 410, [API]: 404 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
		serve({ "https://old.test": 410, [API]: 403 });
		expect((await call("GET", "https://old.test")).status).toBe(410);
	});

	test("a POST is never replayed", async () => {
		const asked = serve({ "https://old.test": 410 });
		expect((await call("POST", "https://old.test")).status).toBe(410);
		expect(asked).toEqual(["https://old.test"]);
	});
});
