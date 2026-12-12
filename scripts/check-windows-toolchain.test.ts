import { describe, expect, test } from "bun:test";
import {
	compareVersions,
	evaluateToolchain,
} from "./check-windows-toolchain.ts";

const base = {
	platform: "win32" as NodeJS.Platform,
	bunVersion: "1.4.3",
	nodeVersion: "v22.11.0",
	docker: true,
	msvc: true,
};

describe("compareVersions", () => {
	test("orders numeric segments", () => {
		expect(compareVersions("1.5.0", "1.4.3")).toBe(1);
		expect(compareVersions("1.4.3", "1.4.3")).toBe(0);
		expect(compareVersions("1.4.2", "1.4.3")).toBe(-1);
		expect(compareVersions("2", "1.9.9")).toBe(1);
	});
});

describe("evaluateToolchain", () => {
	test("passes when required tools are present", () => {
		const { ok, rows } = evaluateToolchain(base);
		expect(ok).toBe(true);
		expect(rows.every((row) => row.ok)).toBe(true);
	});

	test("fails on an old Bun", () => {
		const { ok, rows } = evaluateToolchain({ ...base, bunVersion: "1.3.9" });
		expect(ok).toBe(false);
		expect(rows.find((row) => row.name === "Bun")?.ok).toBe(false);
	});

	test("fails when Node is missing or too old", () => {
		expect(evaluateToolchain({ ...base, nodeVersion: null }).ok).toBe(false);
		expect(evaluateToolchain({ ...base, nodeVersion: "v20.1.0" }).ok).toBe(
			false,
		);
	});

	test("missing optional tools do not fail the required set", () => {
		const { ok, rows } = evaluateToolchain({
			...base,
			docker: false,
			msvc: false,
		});
		expect(ok).toBe(true);
		expect(rows.find((row) => row.name === "Docker")?.required).toBe(false);
		expect(
			rows.find((row) => row.name === "MSVC (VS C++ Build Tools)")?.ok,
		).toBe(false);
	});

	test("only reports MSVC on Windows", () => {
		const { rows } = evaluateToolchain({ ...base, platform: "darwin" });
		expect(rows.some((row) => row.name.startsWith("MSVC"))).toBe(false);
	});
});
