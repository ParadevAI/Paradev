import { expect, test } from "bun:test";
import { hostReadStatus } from "./hostReadStatus";

const read = {
	hostUrl: "https://relay.test/hosts/a",
	isResolving: false,
	hasData: false,
	hasFailed: false,
};

test("a host that cannot be reached is a failure, not an empty answer", () => {
	expect(hostReadStatus({ ...read, hostUrl: null })).toBe("failed");
	expect(hostReadStatus({ ...read, hasFailed: true })).toBe("failed");
});

test("a host that is not known yet is pending", () => {
	expect(hostReadStatus({ ...read, hostUrl: null, isResolving: true })).toBe(
		"pending",
	);
	expect(hostReadStatus(read)).toBe("pending");
});

test("loaded data stays when the host goes away or a refresh fails", () => {
	expect(
		hostReadStatus({ ...read, hasData: true, hostUrl: null, hasFailed: true }),
	).toBe("ready");
});
