import {
	DEV_EMAIL,
	DEV_PASSWORD,
} from "../../packages/shared/src/dev-credentials";

export function workspaceBranchName(
	env: Record<string, string | undefined>,
	directory: string,
) {
	return env.SUPERSET_SANDBOX_WORKSPACE_ID
		? `cloud-${env.SUPERSET_SANDBOX_WORKSPACE_ID}`
		: env.SUPERSET_WORKSPACE_NAME || directory;
}

export function existingLoginNotice(
	accounts: readonly { provider_id: string; has_password: boolean }[],
) {
	if (!accounts.length) return null;
	return accounts.some((a) => a.provider_id === "credential" && a.has_password)
		? "Local Admin has a password credential. Repair does not reset passwords."
		: "Local Admin has a linked account without a password login. Repair skipped. Check the linked sign-in method.";
}

export function isWorkspaceBranch(
	branch: { id: string; name: string; default: boolean; protected: boolean },
	id: string | undefined,
	name: string,
) {
	return (
		!!id &&
		!!name &&
		branch.id === id &&
		branch.name === name &&
		branch.default === false &&
		branch.protected === false
	);
}

export function devApiOrigin(value: string) {
	const url = URL.parse(value);
	if (
		!url ||
		!["http:", "https:"].includes(url.protocol) ||
		!["localhost", "127.0.0.1"].includes(url.hostname) ||
		url.username ||
		url.password ||
		url.pathname !== "/" ||
		url.search ||
		url.hash
	)
		throw new Error("NEXT_PUBLIC_API_URL must be a localhost API origin");
	return url.origin;
}

export async function checkDevAccess(
	api: string,
	ownsSession: (
		id: string,
		userId: string,
		organizationId: string,
	) => Promise<boolean>,
	request: (url: string, options: RequestInit) => Promise<Response> = fetch,
) {
	const origin = devApiOrigin(api);
	const local = async (path: string, options: RequestInit) => {
		const response = await request(origin + path, {
			...options,
			redirect: "manual",
		}).catch(() => {
			throw new Error(
				"Cannot reach the dev API. Check paradev:stack and NEXT_PUBLIC_API_URL.",
			);
		});
		return {
			status: response.status,
			ok: response.ok,
			data: await response.json().catch(() => null),
		};
	};
	const signIn = await local("/api/auth/sign-in/email", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email: DEV_EMAIL, password: DEV_PASSWORD }),
	});
	const token = signIn.data?.token;
	if (!signIn.ok || !token || signIn.data?.user?.email !== DEV_EMAIL) {
		const hint =
			signIn.status === 401
				? " See the cloud-e2e-dev skill for db:seed-dev and --repair-dev-login."
				: "";
		throw new Error(
			`Local Admin sign-in failed (HTTP ${signIn.status}).${hint}`,
		);
	}
	const headers = {
		authorization: `Bearer ${token}`,
		"content-type": "application/json",
	};
	const session = await local("/api/auth/get-session", { headers });
	const organizationId = session.data?.session?.activeOrganizationId;
	const userId = session.data?.user?.id;
	if (
		!session.ok ||
		!userId ||
		userId !== signIn.data.user.id ||
		session.data.user.email !== DEV_EMAIL
	)
		throw new Error(
			`Could not verify the Local Admin session (HTTP ${session.status}).`,
		);
	if (!organizationId)
		throw new Error(
			"Local Admin has no active organization. Select the dev organization in the desktop.",
		);
	const sessionId = session.data.session?.id;
	if (!sessionId || !(await ownsSession(sessionId, userId, organizationId)))
		throw new Error(
			"Local Admin session missing from the verified branch. Check the API port and restart this worktree’s API.",
		);
	const input = encodeURIComponent(
		JSON.stringify({ 0: { json: { organizationId } } }),
	);
	const list = await local(
		`/api/trpc/environment.list?batch=1&input=${input}`,
		{ headers },
	);
	const result = list.data?.[0];
	if (!list.ok || !Array.isArray(result?.result?.data?.json)) {
		const status = result?.error?.json?.data?.httpStatus ?? list.status;
		const hint =
			status === 403
				? " Check membership and the Autumn sandbox cloud_access flag. See the cloud-e2e-dev skill."
				: "";
		throw new Error(
			`environment.list failed for organization ${organizationId} (HTTP ${status}).${hint}`,
		);
	}
	return { api: origin, organizationId, userId, headers };
}

export function canRepairLogin(
	env: Record<string, string | undefined>,
	branchName: string,
) {
	const box = env.SUPERSET_SANDBOX_WORKSPACE_ID;
	const id = box || env.SUPERSET_WORKSPACE_ID;
	if (!id || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
		return false;
	return box ? branchName === `cloud-${id}` : branchName === `dev-${id}`;
}

export async function checkSandboxEntitlement(
	key: string,
	organizationId: string,
	request: (url: string, options: RequestInit) => Promise<Response> = fetch,
) {
	if (!key.startsWith("am_sk_test_"))
		throw new Error("Autumn sandbox key required");
	const response = await request("https://api.useautumn.com/v1/customers.get", {
		method: "POST",
		redirect: "error",
		headers: {
			"Content-Type": "application/json",
			"x-api-version": "2.4.0",
			authorization: `Bearer ${key}`,
		},
		body: JSON.stringify({ customer_id: organizationId }),
	}).catch(() => {
		throw new Error("Cannot reach Autumn Sandbox.");
	});
	if (!response.ok)
		throw new Error(
			`Autumn Sandbox customer lookup failed for organization ${organizationId} (HTTP ${response.status}).`,
		);
	const customer = await response.json().catch(() => null);
	if (
		customer?.env !== "sandbox" ||
		customer.id !== organizationId ||
		!customer.flags?.cloud_access
	)
		throw new Error(
			`Could not verify cloud_access in Autumn Sandbox for organization ${organizationId}. Check the sandbox customer and billing cache.`,
		);
}
