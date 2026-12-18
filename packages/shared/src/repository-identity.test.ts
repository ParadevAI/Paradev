import { expect, test } from "bun:test";
import { repositoryIdentity } from "./repository-identity";

test("normalizes repository URLs without confusing servers or paths", () => {
	expect(repositoryIdentity("git@github.com:Alice/Repo.git")).toBe(
		repositoryIdentity("https://github.com/alice/repo/"),
	);
	expect(repositoryIdentity("ssh://git@git.example.com/team/repo.git")).toBe(
		repositoryIdentity("https://git.example.com/team/repo"),
	);
	expect(repositoryIdentity("ssh://git@git.example.com:22/team/repo.git")).toBe(
		repositoryIdentity("https://git.example.com/team/repo"),
	);
	expect(
		repositoryIdentity("ssh://git@git.example.com:2222/team/repo.git"),
	).not.toBe(repositoryIdentity("https://git.example.com/team/repo"));
	expect(repositoryIdentity("https://other.example.com/team/repo")).not.toBe(
		repositoryIdentity("https://git.example.com/team/repo"),
	);
	expect(repositoryIdentity("/tmp/repo")).toBeNull();
	expect(repositoryIdentity("git@git.example.com:repo.git")).toBe(
		"git.example.com/repo",
	);
	expect(repositoryIdentity("C:/work/repo")).toBeNull();
});
