import { afterEach, expect, test } from "bun:test";
import { CLIError } from "@superset/cli-framework";
import deleteCommand from "./command";

const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const stdinIsTTY = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");

afterEach(() => {
	if (stdinIsTTY) Object.defineProperty(process.stdin, "isTTY", stdinIsTTY);
	else Reflect.deleteProperty(process.stdin, "isTTY");
});

function setStdinTTY(isTTY: boolean) {
	Object.defineProperty(process.stdin, "isTTY", {
		value: isTTY,
		configurable: true,
	});
}

function makeCtx(deleted: string[]) {
	return {
		api: {
			page: {
				delete: {
					mutate: async ({ id }: { id: string }) => {
						deleted.push(id);
					},
				},
			},
		},
		config: {},
		bearer: "bearer-token",
		authSource: "apiKey",
	} as never;
}

function run(options: { yes?: boolean }, deleted: string[]) {
	return deleteCommand.run({
		ctx: makeCtx(deleted),
		args: { page: PAGE_ID } as never,
		options: options as never,
		signal: new AbortController().signal,
	});
}

test("a non-TTY delete without --yes stops before deleting", async () => {
	setStdinTTY(false);
	const deleted: string[] = [];

	const error = await run({}, deleted).catch((caught: unknown) => caught);

	expect(error).toBeInstanceOf(CLIError);
	expect((error as CLIError).message).toContain("every version");
	expect((error as CLIError).suggestion).toBe("Pass --yes to confirm.");
	expect(deleted).toEqual([]);
});

test("a non-TTY delete with --yes deletes the page", async () => {
	setStdinTTY(false);
	const deleted: string[] = [];

	const result = await run({ yes: true }, deleted);

	expect(deleted).toEqual([PAGE_ID]);
	expect(result).toEqual({
		data: { id: PAGE_ID },
		message: `Deleted page ${PAGE_ID}`,
	});
});
