import { expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import { readLoginCode } from "./readLoginCode";

test("a closed pipe stops login and suggests the API key flag", async () => {
	const input = new PassThrough();
	const reading = readLoginCode(input, new AbortController().signal);
	input.end();
	await expect(reading).rejects.toMatchObject({
		message: "Input closed before sign-in completed",
		suggestion: expect.stringContaining("--api-key=-"),
	});
});

test("a silent pipe cannot outlive the authorization window", async () => {
	const input = new PassThrough();
	await expect(
		readLoginCode(input, new AbortController().signal, 5),
	).rejects.toThrow("Authorization timed out");
	expect(input.listenerCount("data")).toBe(0);
});

test("a piped authorization code works without waiting for EOF", async () => {
	const input = new PassThrough();
	const reading = readLoginCode(input, new AbortController().signal);
	input.write("code#state\n");
	expect(await reading).toBe("code#state");
});

test("a browser callback stops reading the pipe", async () => {
	const input = new PassThrough();
	const controller = new AbortController();
	const reading = readLoginCode(input, controller.signal);
	controller.abort();
	expect(await reading).toBe("");
	expect(input.listenerCount("data")).toBe(0);
});
