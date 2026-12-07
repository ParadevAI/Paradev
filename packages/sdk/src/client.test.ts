import { afterEach, beforeEach, expect, test } from "bun:test";
import Default, { Paradev, ParadevError, Superset, SupersetError } from "./index";

const KEYS = ["PARADEV_API_KEY", "SUPERSET_API_KEY"] as const;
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
