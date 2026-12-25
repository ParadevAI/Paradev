import { describe, expect, mock, test } from "bun:test";
import type { CliContext } from "../../lib/command";
import startCommand from "./command";

describe("start auto-update options", () => {
	for (const options of [
		{ autoUpdate: true, daemon: true },
		{ autoUpdate: true, daemon: false },
		{ autoUpdate: false, daemon: false },
		{ autoUpdate: undefined, daemon: undefined },
	]) {
		test(`allows ${JSON.stringify(options)} through to organization lookup`, async () => {
			const lookupError = new Error("Organization lookup reached");
			const query = mock(async () => {
				throw lookupError;
			});
			await expect(
				startCommand.run({
					ctx: {
						api: { user: { myOrganizations: { query } } },
					} as unknown as CliContext,
					args: {},
					options: { ...options, port: undefined, org: undefined },
					signal: new AbortController().signal,
				}),
			).rejects.toBe(lookupError);
			expect(query).toHaveBeenCalledTimes(1);
		});
	}
});
