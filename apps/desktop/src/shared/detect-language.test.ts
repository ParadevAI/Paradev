import { describe, expect, test } from "bun:test";
import { detectLanguage } from "./detect-language";

describe("detectLanguage", () => {
	test("detects dotenv files as shell", () => {
		expect(detectLanguage(".env")).toBe("shell");
		expect(detectLanguage(".env.local")).toBe("shell");
		expect(detectLanguage(".env.production")).toBe("shell");
		expect(detectLanguage("apps/web/.env.test")).toBe("shell");
		expect(detectLanguage("C:\\repo\\.ENV.LOCAL")).toBe("shell");
		expect(detectLanguage("production.env")).toBe("shell");
		expect(detectLanguage(".env-sample")).toBe("shell");
		expect(detectLanguage(".env_test")).toBe("shell");
		expect(detectLanguage(".envrc")).toBe("shell");
	});

	test("keeps a known extension ahead of the dotenv prefix", () => {
		expect(detectLanguage(".env.json")).toBe("json");
		expect(detectLanguage("env.d.ts")).toBe("typescript");
	});

	test("does not treat other files ending in an env variant as shell", () => {
		expect(detectLanguage("config.local")).toBe("plaintext");
		expect(detectLanguage("settings.test")).toBe("plaintext");
		expect(detectLanguage("env.local")).toBe("plaintext");
		expect(detectLanguage(".environment")).toBe("plaintext");
		expect(detectLanguage(".envoy")).toBe("plaintext");
	});

	test.each([
		["mts", "typescript"],
		["cts", "typescript"],
		["jsonc", "json"],
		["markdown", "markdown"],
		["pyi", "python"],
		["kts", "kotlin"],
		["cc", "cpp"],
		["cxx", "cpp"],
		["hh", "cpp"],
		["hxx", "cpp"],
	])("gives .%s files the language of their common extension", (ext, language) => {
		expect(detectLanguage(`src/file.${ext}`)).toBe(language);
	});
});
