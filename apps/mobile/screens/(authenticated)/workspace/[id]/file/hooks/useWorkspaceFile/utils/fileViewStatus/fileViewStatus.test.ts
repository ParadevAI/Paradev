import { expect, test } from "bun:test";
import { fileViewStatus } from "./fileViewStatus";

const waiting = {
	hasFile: false,
	isError: false,
	hasHost: false,
	isResolving: true,
	sandboxUnreachable: false,
};

test("a host that has not answered yet is loading, not unreachable", () => {
	expect(fileViewStatus(waiting)).toBe("loading");
	expect(
		fileViewStatus({ ...waiting, hasHost: true, isResolving: false }),
	).toBe("loading");
});

test("no host to ask is unreachable", () => {
	expect(fileViewStatus({ ...waiting, isResolving: false })).toBe(
		"unreachable",
	);
	expect(fileViewStatus({ ...waiting, sandboxUnreachable: true })).toBe(
		"unreachable",
	);
});

test("a file already read stays when a later read fails or the host goes away", () => {
	expect(
		fileViewStatus({
			...waiting,
			hasFile: true,
			isError: true,
			isResolving: false,
		}),
	).toBe("ready");
	expect(fileViewStatus({ ...waiting, hasHost: true, isError: true })).toBe(
		"failed",
	);
});
