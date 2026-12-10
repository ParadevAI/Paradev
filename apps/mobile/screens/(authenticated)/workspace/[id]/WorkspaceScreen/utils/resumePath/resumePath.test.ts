import { expect, test } from "bun:test";
import { resumePath } from "./resumePath";

const unanswered = {
	hostVersion: null,
	answered: false,
	checking: false,
	rechecked: false,
};

test.each<[string, Partial<typeof unanswered>, string]>([
	["a check that failed before the wake is asked again", {}, "recheck"],
	["the first check is still running", { checking: true }, "wait"],
	[
		"the second check is still running",
		{ rechecked: true, checking: true },
		"wait",
	],
	["the check after the wake failed too", { rechecked: true }, "replace"],
	[
		"a host that keeps the id",
		{ answered: true, hostVersion: "2.0.13" },
		"inPlace",
	],
	["an older host", { answered: true, hostVersion: "2.0.12" }, "replace"],
])("%s", (_, change, path) => {
	expect(resumePath({ ...unanswered, ...change })).toBe(path);
});
