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
