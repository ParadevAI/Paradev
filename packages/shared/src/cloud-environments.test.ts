import { describe, expect, it, test } from "bun:test";
import {
	groupEnvironmentsForProject,
	selectCloudEnvironment,
} from "./cloud-environments";

const withRepos = (id: string, name: string) => ({
	id,
	name,
	repositories: [{}],
});
const kiet = withRepos(
	"11111111-1111-4111-8111-111111111111",
	"Kiet's Superset",
);
const satya = withRepos("22222222-2222-4222-8222-222222222222", "Superset");
const empty = {
	id: "33333333-3333-4333-8333-333333333333",
	name: "Empty",
	repositories: [],
};

describe("selectCloudEnvironment", () => {
	test("finds an environment by id", () => {
		expect(selectCloudEnvironment([kiet, satya], satya.id)).toBe(satya);
	});

	test("does not match a name", () => {
		expect(selectCloudEnvironment([kiet, satya], "Superset")).toBeUndefined();
		expect(selectCloudEnvironment([kiet, satya], "superset")).toBeUndefined();
	});

	test("nothing requested takes the only environment with repositories", () => {
		expect(selectCloudEnvironment([empty, kiet], undefined)).toBe(kiet);
	});

	test("nothing requested picks none among several", () => {
		expect(selectCloudEnvironment([kiet, satya], undefined)).toBeUndefined();
	});
});

const env = (id: string, projectIds: string[], ...repos: string[]) => ({
	id,
	projectIds,
	repositories: repos.map((fullName) => ({ fullName })),
});

describe("groupEnvironmentsForProject", () => {
	it("links by project or by the repository it opens on, ignoring case", () => {
		const environments = [
			env("explicit", ["p1"], "o/other"),
			env("primary", [], "O/REPO"),
			env("secondary", [], "o/other", "o/repo"),
			env("unrelated", ["p2"], "o/other"),
		];
		const { linked, other } = groupEnvironmentsForProject({
			environments,
			projectId: "p1",
			repositoryFullName: "o/repo",
		});
		expect(linked.map((row) => row.id)).toEqual(["explicit", "primary"]);
		expect(other.map((row) => row.id)).toEqual(["secondary", "unrelated"]);
	});

	it("puts everything in other without a project", () => {
		const environments = [env("a", ["p1"], "o/repo")];
		const { linked, other } = groupEnvironmentsForProject({
			environments,
			projectId: null,
			repositoryFullName: null,
		});
		expect(linked).toEqual([]);
		expect(other).toEqual(environments);
	});
});
