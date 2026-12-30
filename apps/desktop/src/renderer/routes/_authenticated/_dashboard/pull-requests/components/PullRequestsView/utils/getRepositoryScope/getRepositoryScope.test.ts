import { expect, test } from "bun:test";
import { getRepositoryScope } from "./getRepositoryScope";

const projects = [
	{ projectKey: "api", repoOwner: "Acme" },
	{ projectKey: "web", repoOwner: "acme" },
	{ projectKey: "docs", repoOwner: "Other" },
	{ projectKey: "local", repoOwner: null },
];

test("a saved organization includes future repositories without changing the filter", () => {
	const filter = "ACME";
	expect([...getRepositoryScope(projects, filter).projectIds]).toEqual([
		"api",
		"web",
	]);
	const updated = [...projects, { projectKey: "desktop", repoOwner: "Acme" }];
	expect([...getRepositoryScope(updated, filter).projectIds]).toEqual([
		"api",
		"web",
		"desktop",
	]);
});

test("deduplicates owner logins and drops only missing organizations", () => {
	const scope = getRepositoryScope(projects, "other,missing,Acme");
	expect(scope.organizations).toEqual(["Acme", "Other"]);
	expect(scope.availableOrgs).toBe("other,Acme");
	expect([...scope.projectIds]).toEqual(["api", "web", "docs"]);
});

test("a missing owner does not broaden a pending search to every project", () => {
	expect(getRepositoryScope(projects, "missing").projectIds.size).toBe(0);
	expect(getRepositoryScope(projects, null).projectIds.has("local")).toBe(true);
});
