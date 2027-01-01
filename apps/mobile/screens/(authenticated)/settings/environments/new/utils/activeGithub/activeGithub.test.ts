import { expect, test } from "bun:test";
import { activeGithub } from "./activeGithub";

test("a suspended installation and its repositories are left out", () => {
	const active = { id: "a", suspended: false };
	const suspended = { id: "b", suspended: true };
	const web = { installationId: "a", fullName: "acme/web" };
	const old = { installationId: "b", fullName: "old/api" };
	expect(activeGithub([active, suspended], [old, web])).toEqual({
		installations: [active],
		repositories: [web],
	});
	expect(activeGithub([suspended], [old])).toEqual({
		installations: [],
		repositories: [],
	});
});
