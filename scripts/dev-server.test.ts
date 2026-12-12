import { describe, expect, test } from "bun:test";
import {
	buildEnv,
	buildPlan,
	expandTokens,
	parseArgs,
	parseEnvFile,
	resolvePort,
} from "./dev-server.ts";

describe("parseEnvFile", () => {
	test("reads plain, exported, quoted, and blank lines", () => {
		const env = parseEnvFile(
			[
				"# a comment",
				"",
				"API_PORT=4000",
				"export NEXT_PUBLIC_API_URL=http://localhost:3001",
				'WITH_SPACES="http://localhost:3000/a b"',
				"SINGLE='keep $dollars'",
				"TRAILING=value # inline comment",
			].join("\n"),
		);
		expect(env.API_PORT).toBe("4000");
		expect(env.NEXT_PUBLIC_API_URL).toBe("http://localhost:3001");
		expect(env.WITH_SPACES).toBe("http://localhost:3000/a b");
		expect(env.SINGLE).toBe("keep $dollars");
		expect(env.TRAILING).toBe("value");
	});

	test("handles CRLF line endings", () => {
		expect(parseEnvFile("A=1\r\nB=2\r\n")).toEqual({ A: "1", B: "2" });
	});
});

describe("resolvePort", () => {
	test("uses the env value when it is a usable port", () => {
		expect(resolvePort("4000", "3001")).toBe("4000");
	});
	test("falls back when unset, empty, non-numeric, or out of range", () => {
		expect(resolvePort(undefined, "3001")).toBe("3001");
		expect(resolvePort("", "3001")).toBe("3001");
		expect(resolvePort("abc", "3001")).toBe("3001");
		expect(resolvePort("0", "3001")).toBe("3001");
		expect(resolvePort("70000", "3001")).toBe("3001");
	});
});

describe("expandTokens", () => {
	test("substitutes the port and env names, empty when unset", () => {
		expect(expandTokens("@port@", {}, "3001")).toBe("3001");
		expect(expandTokens("@A@", { A: "x" })).toBe("x");
		expect(expandTokens("@MISSING@", {})).toBe("");
	});
});

describe("buildEnv", () => {
	test("process env wins over the file, defaults only fill gaps, overrides always apply", () => {
		const env = buildEnv({
			fileEnv: { A: "file", B: "file", C: "file" },
			baseEnv: { A: "process" },
			defaults: { B: "default", D: "default" },
			overrides: { C: "override" },
		});
		expect(env.A).toBe("process");
		expect(env.B).toBe("file");
		expect(env.C).toBe("override");
		expect(env.D).toBe("default");
	});
});

describe("buildPlan", () => {
	test("api builds a shell-free argv with the default port", () => {
		const plan = buildPlan({
			command: ["next", "dev", "--port", "@port@"],
			fileEnv: {},
			baseEnv: {},
			portDefault: "3001",
			portVar: "API_PORT",
		});
		expect(plan.argv).toEqual(["next", "dev", "--port", "3001"]);
	});

	test("api honours API_PORT", () => {
		const plan = buildPlan({
			command: ["next", "dev", "--port", "@port@"],
			baseEnv: { API_PORT: "4100" },
			portDefault: "3001",
			portVar: "API_PORT",
		});
		expect(plan.argv).toEqual(["next", "dev", "--port", "4100"]);
	});

	test("relay expands both the port and the API URL default", () => {
		const plan = buildPlan({
			command: [
				"wrangler",
				"dev",
				"--port",
				"@port@",
				"--var",
				"NEXT_PUBLIC_API_URL:@NEXT_PUBLIC_API_URL@",
			],
			baseEnv: {},
			portDefault: "8787",
			portVar: "RELAY_PORT",
			defaults: { NEXT_PUBLIC_API_URL: "http://localhost:3001" },
		});
		expect(plan.argv).toEqual([
			"wrangler",
			"dev",
			"--port",
			"8787",
			"--var",
			"NEXT_PUBLIC_API_URL:http://localhost:3001",
		]);
		expect(plan.env.NEXT_PUBLIC_API_URL).toBe("http://localhost:3001");
	});
});

describe("parseArgs", () => {
	test("reads flags before -- and the command after it", () => {
		const parsed = parseArgs([
			"--port-default",
			"3001",
			"--port-var",
			"API_PORT",
			"--env-map",
			"K=V",
			"--",
			"next",
			"dev",
		]);
		expect(parsed.portDefault).toBe("3001");
		expect(parsed.portVar).toBe("API_PORT");
		expect(parsed.overrides).toEqual({ K: "V" });
		expect(parsed.command).toEqual(["next", "dev"]);
	});

	test("rejects unknown flags and value-less flags", () => {
		expect(() => parseArgs(["--nope", "1", "--", "x"])).toThrow("unknown flag");
		expect(() => parseArgs(["--cwd"])).toThrow("needs a value");
	});
});
