import { expect, test } from "bun:test";
import { DEV_EMAIL } from "../../packages/shared/src/dev-credentials";
import {
	canRepairLogin,
	checkDevAccess,
	checkSandboxEntitlement,
	existingLoginNotice,
	isWorkspaceBranch,
	workspaceBranchName,
} from "./access";

const origin = "http://localhost:3100";
const user = { id: "dev", email: DEV_EMAIL };
const signIn = { token: "private-token", user };
const session = {
	user,
	session: { id: "local-session", activeOrganizationId: "dev-org" },
};

test("checks the active organization with the dev session before seeding", async () => {
	const paths: string[] = [];
	const result = await checkDevAccess(
		origin,
		async (id, userId, org) =>
			id === "local-session" && userId === user.id && org === "dev-org",
		async (url, options) => {
			const { pathname, searchParams } = new URL(url);
			paths.push(pathname);
			expect(options.redirect).toBe("manual");
			if (paths.length === 1) return Response.json(signIn);
			expect(new Headers(options.headers).get("authorization")).toBe(
				"Bearer private-token",
			);
			if (paths.length === 2) return Response.json(session);
			expect(JSON.parse(searchParams.get("input") ?? "")).toEqual({
				0: { json: { organizationId: "dev-org" } },
			});
			return Response.json([{ result: { data: { json: [] } } }]);
		},
	);
	expect(paths).toEqual([
		"/api/auth/sign-in/email",
		"/api/auth/get-session",
		"/api/trpc/environment.list",
	]);
	expect(result.organizationId).toBe("dev-org");
});

test("rejects remote APIs before sending dev credentials", async () => {
	let called = false;
	await expect(
		checkDevAccess(
			"https://example.org",
			async () => true,
			async () => {
				called = true;
				return Response.json({});
			},
		),
	).rejects.toThrow("localhost");
	expect(called).toBe(false);
});

test("a failed sign-in suggests dev login repair without echoing the response", async () => {
	const error = await checkDevAccess(
		origin,
		async () => true,
		async () => Response.json(signIn, { status: 401 }),
	).catch(String);
	expect(error).toContain("--repair-dev-login");
	expect(error).not.toContain(signIn.token);
});

test("rejects an unrelated session", async () => {
	const responses = [
		signIn,
		{ ...session, user: { id: "other", email: DEV_EMAIL } },
	];
	await expect(
		checkDevAccess(
			origin,
			async () => true,
			async () => Response.json(responses.shift()),
		),
	).rejects.toThrow("Local Admin session");
});

test("a denied cloud lookup points to the active organization and entitlement", async () => {
	const responses = [
		signIn,
		session,
		[{ error: { json: { data: { httpStatus: 403 } } } }],
	];
	await expect(
		checkDevAccess(
			origin,
			async () => true,
			async () => Response.json(responses.shift()),
		),
	).rejects.toThrow(/dev-org.*403.*cloud_access/);
});

test("a missing active organization stops before requesting environments", async () => {
	const responses = [
		signIn,
		{ user, session: { id: "local-session", activeOrganizationId: null } },
	];
	await expect(
		checkDevAccess(
			origin,
			async () => true,
			async () => Response.json(responses.shift()),
		),
	).rejects.toThrow("no active organization");
});

test("an HTTP failure without a tRPC body cannot grant access", async () => {
	const responses = [
		Response.json(signIn),
		Response.json(session),
		new Response("offline", { status: 503 }),
	];
	await expect(
		checkDevAccess(
			origin,
			async () => true,
			async () => responses.shift() ?? Response.error(),
		),
	).rejects.toThrow("HTTP 503");
});

test("only a matching disposable branch can receive a dev login", () => {
	const branch = {
		id: "br-a",
		name: "test-worktree",
		default: false,
		protected: false,
	};
	expect(isWorkspaceBranch(branch, branch.id, branch.name)).toBe(true);
	for (const change of [
		{ protected: true },
		{ default: true },
		{ name: "staging" },
		{ id: "br-other" },
	]) {
		expect(
			isWorkspaceBranch({ ...branch, ...change }, branch.id, branch.name),
		).toBe(false);
	}
	expect(isWorkspaceBranch(branch, undefined, branch.name)).toBe(false);
});

test("the session must exist on this branch even if both API servers have the same dev account", async () => {
	const responses = [signIn, session];
	let calls = 0;
	await expect(
		checkDevAccess(
			origin,
			async () => false,
			async () => {
				calls++;
				return Response.json(responses.shift());
			},
		),
	).rejects.toThrow("verified branch");
	expect(calls).toBe(2);
});

test("the branch name follows setup even when a worktree moves", () => {
	const local = { SUPERSET_WORKSPACE_NAME: "configured" };
	expect(workspaceBranchName(local, "renamed")).toBe("configured");
	expect(workspaceBranchName({}, "folder")).toBe("folder");
	expect(
		workspaceBranchName(
			{ ...local, SUPERSET_SANDBOX_WORKSPACE_ID: "box-id" },
			"folder",
		),
	).toBe("cloud-box-id");
});

test("only a user with no account links can receive a new login", () => {
	const linked = { provider_id: "oauth", has_password: false };
	const credential = { provider_id: "credential", has_password: true };
	expect(existingLoginNotice([])).toBeNull();
	expect(existingLoginNotice([linked])).toContain("without a password login");
	expect(
		existingLoginNotice([{ ...credential, has_password: false }]),
	).toContain("without a password login");
	expect(existingLoginNotice([linked, credential])).toContain("does not reset");
});

test("repair refuses a reusable display name even on a matching Neon branch", () => {
	const id = "f81534b4-9bcb-4ff5-8698-523bc895449a";
	const local = { SUPERSET_WORKSPACE_ID: id };
	expect(canRepairLogin(local, "shared")).toBe(false);
	expect(canRepairLogin(local, `dev-${id}`)).toBe(true);
	expect(
		canRepairLogin({ ...local, SUPERSET_WORKSPACE_ID: "shared" }, "dev-shared"),
	).toBe(false);
	const cloud = { SUPERSET_SANDBOX_WORKSPACE_ID: id };
	expect(canRepairLogin(cloud, `cloud-${id}`)).toBe(true);
	expect(canRepairLogin(cloud, `dev-${id}`)).toBe(false);
});
test("a cached API success cannot replace the sandbox customer's cloud flag", async () => {
	const check = (customer: object) =>
		checkSandboxEntitlement("am_sk_test_example", "dev", async () =>
			Response.json(customer),
		);
	const entitled = { env: "sandbox", id: "dev", flags: { cloud_access: {} } };
	await check(entitled);
	for (const other of [{ flags: {} }, { env: "live" }, { id: "another" }])
		await expect(check({ ...entitled, ...other })).rejects.toThrow(
			"cloud_access",
		);
});
