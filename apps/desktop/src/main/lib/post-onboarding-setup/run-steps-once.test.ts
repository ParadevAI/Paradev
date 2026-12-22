import { describe, expect, test } from "bun:test";
import { runStepsOnce } from "./run-steps-once";

describe("runStepsOnce", () => {
	test("runs nothing until called, then every step once", () => {
		const ran: string[] = [];
		const run = runStepsOnce([
			["a", () => void ran.push("a")],
			["b", () => void ran.push("b")],
		]);
		expect(ran).toEqual([]);

		run();
		run();
		expect(ran).toEqual(["a", "b"]);
	});

	test("a step that throws or rejects is logged once and does not stop the others", async () => {
		const ran: string[] = [];
		const logged: string[] = [];
		const run = runStepsOnce(
			[
				[
					"throws",
					() => {
						throw new Error("denied");
					},
				],
				["rejects", () => Promise.reject(new Error("offline"))],
				["after", () => void ran.push("after")],
			],
			(message) => logged.push(message),
		);

		run();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ran).toEqual(["after"]);
		expect(logged).toEqual([
			"[post-onboarding-setup] throws failed:",
			"[post-onboarding-setup] rejects failed:",
		]);
	});
});
