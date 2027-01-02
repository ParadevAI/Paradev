import { afterEach, beforeEach, expect, test } from "bun:test";
import Default, { Paradev, ParadevError, Superset, SupersetError } from "./index";

const KEYS = [
	"PARADEV_API_KEY",
	"SUPERSET_API_KEY",
	"PARADEV_LOG",
	"SUPERSET_LOG",
] as const;
let saved: Record<string, string | undefined>;

beforeEach(() => {
	saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
	for (const key of KEYS) delete process.env[key];
});

afterEach(() => {
	for (const key of KEYS) {
		if (saved[key] === undefined) delete process.env[key];
		else process.env[key] = saved[key];
	}
});

test("Superset and the default export are the Paradev constructor", () => {
	expect(Superset).toBe(Paradev);
	expect(Default).toBe(Paradev);
	expect(SupersetError).toBe(ParadevError);
	expect(new Superset({ apiKey: "k" })).toBeInstanceOf(Paradev);
});

test("PARADEV_API_KEY wins over SUPERSET_API_KEY", () => {
	process.env.PARADEV_API_KEY = "paradev-key";
	process.env.SUPERSET_API_KEY = "superset-key";
	expect(new Paradev().apiKey).toBe("paradev-key");
});

test("SUPERSET_API_KEY is used when PARADEV_API_KEY is not set", () => {
	process.env.SUPERSET_API_KEY = "superset-key";
	expect(new Paradev().apiKey).toBe("superset-key");
});

test("a missing key names PARADEV_API_KEY", () => {
	expect(() => new Paradev()).toThrow(ParadevError);
	expect(() => new Paradev()).toThrow("PARADEV_API_KEY");
});

test("an invalid log level names the variable that was read", () => {
	process.env.SUPERSET_LOG = "loud";
	const warnings: string[] = [];
	const logger = { ...console, warn: (message: string) => warnings.push(message) };
	new Paradev({ apiKey: "k", logger });
	expect(warnings).toHaveLength(1);
	expect(warnings[0]).toContain("process.env['SUPERSET_LOG']");
});

test("the User-Agent does not follow the constructor name", async () => {
	let userAgent: string | null = null;
	class Custom extends Paradev {}
	const client = new Custom({
		apiKey: "k",
		organizationId: "org",
		baseURL: "https://api.invalid",
		maxRetries: 0,
		fetch: async (_url, init) => {
			userAgent ??= new Headers(init?.headers).get("user-agent");
			return Response.json({ result: { data: { json: [] } } });
		},
	});
	await client.tasks.list();
	expect(userAgent).toStartWith("Paradev/JS ");
});

/** A server that does the work each time, then answers with `respond`. */
function countingClient(respond: (signal: AbortSignal) => Promise<Response>) {
	const handled: string[] = [];
	const client = new Paradev({
		apiKey: "sk_test_fake",
		organizationId: "org",
		baseURL: "https://api.invalid",
		maxRetries: 1,
		timeout: 20,
		fetch: async (url, init) => {
			const { pathname } = new URL(String(url));
			if (pathname.endsWith("/analytics.captureEvent"))
				return Response.json({});
			if (pathname.endsWith("/cloudWorkspace.hostTicket"))
				return envelope({
					url: "https://gate.invalid",
					token: "ticket",
					expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
				});
			if (pathname.endsWith("/environment.list"))
				return envelope([{ id: "e", name: "web", repositories: [{}] }]);
			handled.push(pathname);
			return respond(init?.signal as AbortSignal);
		},
	});
	return { client, handled };
}

function envelope(json: unknown) {
	return Response.json({ result: { data: { json } } });
}

const noAnswer = (signal: AbortSignal) =>
	new Promise<Response>((_, reject) =>
		signal.addEventListener("abort", () => reject(signal.reason)),
	);
const dropped = async () => {
	throw new TypeError("fetch failed", {
		cause: Object.assign(new Error("other side closed"), {
			code: "UND_ERR_SOCKET",
		}),
	});
};
const status = (code: number) => async () =>
	new Response(null, { status: code, headers: { "retry-after-ms": "1" } });

const runsOnce: Array<[string, (client: Paradev) => PromiseLike<unknown>]> = [
	["tasks.create", (c) => c.tasks.create({ title: "t" })],
	["workspaces.create", (c) => c.workspaces.create()],
	["agents.create", (c) => c.agents.create({ workspaceId: "ws", agent: "a" })],
	["terminals.create", (c) => c.terminals.create({ workspaceId: "ws" })],
	[
		"terminals.send",
		(c) => c.terminals.send({ workspaceId: "ws", terminalId: "t", text: "go" }),
	],
];

for (const [name, call] of runsOnce) {
	for (const [fault, respond] of [
		["a timeout", noAnswer],
		["a dropped connection", dropped],
		["a 504", status(504)],
	] as const) {
		test(`${name} is sent once after ${fault}`, async () => {
			const { client, handled } = countingClient(respond);
			await expect(Promise.resolve(call(client))).rejects.toThrow();
			expect(handled).toHaveLength(1);
		});
	}
}

test("a create is sent again when the server refused it or no connection opened", async () => {
	const refused = async () => {
		throw new TypeError("fetch failed", {
			cause: Object.assign(new Error("refused"), { code: "ECONNREFUSED" }),
		});
	};
	for (const respond of [status(429), refused]) {
		const { client, handled } = countingClient(respond);
		await expect(
			Promise.resolve(client.tasks.create({ title: "t" })),
		).rejects.toThrow();
		expect(handled).toHaveLength(2);
	}
});

test("an update is still sent again after a 504", async () => {
	const { client, handled } = countingClient(status(504));
	await expect(
		Promise.resolve(client.tasks.update({ id: "t", title: "new" })),
	).rejects.toThrow();
	expect(handled).toHaveLength(2);
});
