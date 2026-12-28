import { describe, expect, test } from "bun:test";
import { pickGithubStatus } from "./pickGithubStatus";

const NOW = 1_000;

const hold = (
	reason: "rate-limited" | "unreachable" | "auth",
	until = NOW + 60_000,
) => ({
	reason,
	since: NOW,
	until,
});

describe("pickGithubStatus", () => {
	test("returns null when every host is healthy or predates the field", () => {
		expect(
			pickGithubStatus(
				[
					{ machineId: "local", status: null },
					{ machineId: "remote", status: undefined },
				],
				"local",
				NOW,
			),
		).toBeNull();
	});

	test("prefers the local machine's hold over a remote one", () => {
		expect(
			pickGithubStatus(
				[
					{ machineId: "remote", status: hold("unreachable") },
					{ machineId: "local", status: hold("rate-limited") },
				],
				"local",
				NOW,
			),
		).toEqual({ machineId: "local", status: hold("rate-limited") });
	});

	test("falls back to any remote hold when the local sweep is healthy", () => {
		expect(
			pickGithubStatus(
				[
					{ machineId: "local", status: null },
					{ machineId: "remote", status: hold("auth") },
				],
				"local",
				NOW,
			),
		).toEqual({ machineId: "remote", status: hold("auth") });
	});

	test("waits for the first failed retry before showing unreachable", () => {
		const status = { ...hold("unreachable"), unreachableAttempts: 1 };
		const local = { machineId: "local", status };
		expect(pickGithubStatus([local], "local", NOW)).toBeNull();
		status.unreachableAttempts = 2;
		expect(pickGithubStatus([local], "local", NOW)).toEqual(local);
	});

	test("shows a first outage that inherited a long credential backoff", () => {
		const local = {
			machineId: "local",
			status: {
				...hold("unreachable", NOW + 30 * 60_000),
				unreachableAttempts: 1,
			},
		};
		expect(pickGithubStatus([local], "local", NOW)).toEqual(local);
	});

	test("a transient local failure does not hide a remote sign-in prompt", () => {
		const remote = { machineId: "remote", status: hold("auth") };
		expect(
			pickGithubStatus(
				[
					{
						machineId: "local",
						status: { ...hold("unreachable"), unreachableAttempts: 1 },
					},
					remote,
				],
				"local",
				NOW,
			),
		).toEqual(remote);
	});

	test("keeps outages visible on hosts that do not report attempts", () => {
		const remote = { machineId: "remote", status: hold("unreachable") };
		expect(pickGithubStatus([remote], "local", NOW)).toEqual(remote);
	});

	test("skips a hold whose retry time has passed", () => {
		expect(
			pickGithubStatus(
				[
					{ machineId: "local", status: hold("unreachable", NOW - 1) },
					{ machineId: "remote", status: hold("auth") },
				],
				"local",
				NOW,
			),
		).toEqual({ machineId: "remote", status: hold("auth") });
	});
});
