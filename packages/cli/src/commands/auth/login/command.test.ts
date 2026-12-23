import { expect, test } from "bun:test";
import type { ApiClient } from "../../../lib/api-client";
import { pickOrganization } from "./command";

test("redirected stdin cannot answer the organization picker even with terminal output", async () => {
	const stdin = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
	const stdout = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
	const api = {
		user: {
			myOrganizations: {
				query: async () => [
					{ id: "a", slug: "alpha" },
					{ id: "b", slug: "beta" },
				],
			},
			myOrganization: { query: async () => null },
		},
	} as unknown as ApiClient;
	try {
		Object.defineProperty(process.stdin, "isTTY", {
			value: false,
			configurable: true,
		});
		Object.defineProperty(process.stdout, "isTTY", {
			value: true,
			configurable: true,
		});
		await expect(
			pickOrganization({ api, requested: undefined }),
		).rejects.toMatchObject({
			message: expect.stringContaining("--organization"),
			suggestion: "Available: alpha, beta",
		});
	} finally {
		if (stdin) Object.defineProperty(process.stdin, "isTTY", stdin);
		else Reflect.deleteProperty(process.stdin, "isTTY");
		if (stdout) Object.defineProperty(process.stdout, "isTTY", stdout);
		else Reflect.deleteProperty(process.stdout, "isTTY");
	}
});
