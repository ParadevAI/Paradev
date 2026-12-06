import { expect, test } from "bun:test";
import {
	deleteStaleBuildBoxes,
	isRepositoryOutOfInstallationReach,
} from "./start";

test("a stale build's boxes are all deleted, its template box too, past one that fails", async () => {
	const deleted: string[] = [];
	await deleteStaleBuildBoxes(["aaa"], async (name) => {
		deleted.push(name);
		if (name === "envb-aaa") throw new Error("busy");
	});
	expect(deleted).toEqual(["envb-aaa", "envb-aaa-fresh", "envb-aaa-tpl"]);
});

const OUT_OF_REACH =
	"There is at least one repository that does not exist or is not accessible to the parent installation. - https://docs.github.com/rest/reference/apps#create-an-installation-access-token-for-an-app";

function httpError(status: number, message: string): Error {
	return Object.assign(new Error(message), { name: "HttpError", status });
}

test("GitHub refusing a token for a repository the installation cannot reach is out of reach", () => {
	expect(isRepositoryOutOfInstallationReach(httpError(422, OUT_OF_REACH))).toBe(
		true,
	);
});

test("other token failures are not out of reach", () => {
	expect(
		isRepositoryOutOfInstallationReach(httpError(422, "Validation Failed")),
	).toBe(false);
	expect(isRepositoryOutOfInstallationReach(httpError(403, OUT_OF_REACH))).toBe(
		false,
	);
	expect(
		isRepositoryOutOfInstallationReach(httpError(500, "Server Error")),
	).toBe(false);
	expect(isRepositoryOutOfInstallationReach(new Error(OUT_OF_REACH))).toBe(
		false,
	);
	expect(isRepositoryOutOfInstallationReach(undefined)).toBe(false);
});
