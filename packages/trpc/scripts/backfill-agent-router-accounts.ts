import { createHash, randomBytes } from "node:crypto";
import { SQL } from "bun";
import { decryptAgentCredential } from "../src/router/agent-credential/utils/crypto";

/**
 * Copies Claude tokens and provider API keys from `agent_credentials` to the
 * agent router's `agent_accounts`, once per organization the person is in, and
 * creates the router's rows for those organizations and people.
 *
 * Reports counts unless `--apply` is passed. Safe to run again: a person who
 * already has a router account for the agent in an organization is skipped.
 * `--delete` removes what this script created and nothing else; an
 * organization that has been used or configured since stays.
 *
 * ChatGPT sign-ins stay: a refresh token works once, so a copy would sign the
 * person out. The router cannot hold gateway keys or custom endpoints.
 *
 * Actions logs are public: print counts only.
 *
 * Usage: bun run packages/trpc/scripts/backfill-agent-router-accounts.ts [--delete] [--user <id>] [--apply]
 */

const PROVIDERS = {
	claude: { provider: "anthropic", host: "api.anthropic.com" },
	codex: { provider: "openai", host: "api.openai.com" },
} as const;
const CLAUDE_TOKEN_PREFIX = "sk-ant-oat01-";
const MAX_LABEL = 80;
/** Ids and dates that mark a router row as made here, which is how `--delete` finds it. */
const ID_PREFIX = "bacf1110";
const MADE_HERE_AT = "2000-01-01T00:00:00Z";

type RoutedAgent = keyof typeof PROVIDERS;

interface Organization {
	id: string;
	name: string;
}

interface Credential {
	id: string;
	user_id: string;
	agent: RoutedAgent;
	kind: "subscription" | "api_key";
	encrypted_value: string;
	base_url: string | null;
	provider: string | null;
	account_label: string | null;
	user_email: string | null;
	user_name: string | null;
	organizations: Organization[];
}

function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not set.`);
	return value;
}

function skipReason(row: Credential): string | null {
	if (row.provider === "manual") return "manual sign-in";
	if (row.provider === "chatgpt") return "ChatGPT sign-in";
	if (row.provider) return "gateway key";
	if (
		row.base_url &&
		new URL(row.base_url).hostname !== PROVIDERS[row.agent].host
	)
		return "custom endpoint";
	if (row.agent === "codex" && row.kind === "subscription")
		return "ChatGPT sign-in";
	if (row.organizations.length === 0) return "no organization";
	return null;
}

function markedId(...parts: string[]): string {
	const hex = createHash("sha256").update(parts.join(":")).digest("hex");
	return `${ID_PREFIX}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The rows the router makes itself on an organization's first call. */
async function linkOrganization(
	router: SQL,
	organization: Organization,
): Promise<boolean> {
	return router.begin(async (tx) => {
		await tx`SELECT pg_advisory_xact_lock(hashtext(${`superset-organization:${organization.id}`}))`;
		const [existing] =
			await tx`SELECT 1 FROM superset_organizations WHERE superset_organization_id = ${organization.id}::uuid`;
		if (existing) return false;
		const account = markedId("account", organization.id);
		const workspace = markedId("workspace", organization.id);
		const apiKey = markedId("api-key", organization.id);
		const key = `pdev_${randomBytes(24).toString("base64url")}`;
		await tx`INSERT INTO accounts (id, name) VALUES (${account}::uuid, ${organization.name})`;
		await tx`INSERT INTO workspaces (id, account_id, name) VALUES (${workspace}::uuid, ${account}::uuid, 'Default workspace')`;
		await tx`INSERT INTO api_keys (id, workspace_id, name, key_prefix, key_sha256)
			VALUES (${apiKey}::uuid, ${workspace}::uuid, 'Superset sign-in', ${key.slice(0, 12)}, ${createHash("sha256").update(key).digest("hex")})`;
		await tx`INSERT INTO superset_organizations (superset_organization_id, account_id, default_workspace_id, api_key_id)
			VALUES (${organization.id}::uuid, ${account}::uuid, ${workspace}::uuid, ${apiKey}::uuid)`;
		return true;
	});
}

async function removeBackfill(apply: boolean, userId: string | null) {
	const router = new SQL(required("ROUTER_DATABASE_URL"));
	const marked = `${ID_PREFIX}-%`;
	const results = new Map<string, number>();
	const rollback = new Error("dry run");
	await router
		.begin(async (tx) => {
			const accounts: {
				organization_id: string;
				user_id: string;
				agent: string;
			}[] = await tx`
				DELETE FROM agent_accounts
				WHERE id::text LIKE ${marked} AND (${userId}::uuid IS NULL OR superset_user_id = ${userId}::uuid)
				RETURNING superset_organization_id AS organization_id, superset_user_id AS user_id, agent`;
			count(results, "accounts", accounts.length);
			for (const { organization_id, user_id, agent } of accounts)
				await tx`
					UPDATE agent_accounts SET is_default = true WHERE id = (
						SELECT id FROM agent_accounts
						WHERE superset_organization_id = ${organization_id}::uuid AND superset_user_id = ${user_id}::uuid AND agent = ${agent}
						ORDER BY is_default DESC, status IN ('expired', 'revoked'), priority, created_at
						LIMIT 1
					)`;
			const people = await tx`
				DELETE FROM superset_users u
				WHERE u.updated_at = ${MADE_HERE_AT}::timestamptz AND (${userId}::uuid IS NULL OR u.id = ${userId}::uuid)
					AND NOT EXISTS (SELECT 1 FROM agent_accounts a WHERE a.superset_user_id = u.id)
				RETURNING u.id`;
			count(results, "people", people.length);
			const unused: { account_id: string }[] = await tx`
				DELETE FROM superset_organizations o
				WHERE o.account_id::text LIKE ${marked}
					AND NOT EXISTS (SELECT 1 FROM agent_accounts a WHERE a.superset_organization_id = o.superset_organization_id)
					AND NOT EXISTS (SELECT 1 FROM request_logs l WHERE l.account_id = o.account_id)
					AND NOT EXISTS (SELECT 1 FROM account_members m WHERE m.account_id = o.account_id)
					AND NOT EXISTS (SELECT 1 FROM provider_keys p JOIN workspaces w ON w.id = p.workspace_id WHERE w.account_id = o.account_id)
					AND NOT EXISTS (SELECT 1 FROM workspaces w WHERE w.account_id = o.account_id AND w.id <> o.default_workspace_id)
					AND NOT EXISTS (SELECT 1 FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id WHERE w.account_id = o.account_id AND k.id <> o.api_key_id)
				RETURNING o.account_id`;
			for (const { account_id } of unused)
				await tx`DELETE FROM accounts WHERE id = ${account_id}::uuid`;
			count(results, "organizations", unused.length);
			const [kept] =
				await tx`SELECT count(*)::int AS total FROM superset_organizations WHERE account_id::text LIKE ${marked}`;
			count(results, "organizations kept, in use", kept.total);
			if (!apply) throw rollback;
		})
		.catch((error: unknown) => {
			if (error !== rollback) throw error;
		});
	print(
		apply ? "Deleted" : "Dry run. Pass --apply to delete.\nWould delete",
		results,
	);
	await router.close();
}

async function routerCipher() {
	const raw = Buffer.from(required("ROUTER_ENCRYPTION_KEY"), "base64");
	if (raw.length !== 32)
		throw new Error("ROUTER_ENCRYPTION_KEY must be 32 bytes.");
	const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
		"encrypt",
		"decrypt",
	]);
	return {
		async encrypt(plaintext: string): Promise<string> {
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const sealed = await crypto.subtle.encrypt(
				{ name: "AES-GCM", iv },
				key,
				new TextEncoder().encode(plaintext),
			);
			return `${Buffer.from(iv).toString("base64")}.${Buffer.from(sealed).toString("base64")}`;
		},
		async check(value: string): Promise<void> {
			const [iv = "", sealed = ""] = value.split(".");
			await crypto.subtle
				.decrypt(
					{ name: "AES-GCM", iv: Buffer.from(iv, "base64") },
					key,
					Buffer.from(sealed, "base64"),
				)
				.catch(() => {
					throw new Error("ROUTER_ENCRYPTION_KEY is not the router's key.");
				});
		},
	};
}

function count(tally: Map<string, number>, key: string, by = 1) {
	tally.set(key, (tally.get(key) ?? 0) + by);
}

function print(title: string, tally: Map<string, number>) {
	console.log(title);
	for (const [key, value] of [...tally].sort())
		console.log(`  ${key}: ${value}`);
	if (tally.size === 0) console.log("  none");
}

async function main() {
	const apply = process.argv.includes("--apply");
	const userFlag = process.argv.indexOf("--user");
	const userId = userFlag === -1 ? null : (process.argv[userFlag + 1] ?? "");
	if (userId !== null && !/^[0-9a-f-]{36}$/i.test(userId))
		throw new Error("--user takes a Paradev user id.");

	if (process.argv.includes("--delete")) return removeBackfill(apply, userId);

	const source = new SQL(required("DATABASE_URL_UNPOOLED"));
	const rows: Credential[] = await source`
		SELECT c.id, c.user_id, c.agent, c.kind, c.encrypted_value, c.base_url, c.provider, c.account_label,
			u.email AS user_email, u.name AS user_name,
			COALESCE((
				SELECT json_agg(json_build_object('id', o.id, 'name', o.name))
				FROM auth.organizations o
				WHERE o.id IN (SELECT m.organization_id FROM auth.members m WHERE m.user_id = c.user_id)
			), '[]'::json) AS organizations
		FROM agent_credentials c JOIN auth.users u ON u.id = c.user_id
		WHERE c.agent IN ('claude', 'codex') AND (${userId}::uuid IS NULL OR c.user_id = ${userId}::uuid)`;

	const eligible: Credential[] = [];
	const toCopy = new Map<string, number>();
	const skipped = new Map<string, number>();
	for (const row of rows) {
		const reason = skipReason(row);
		if (reason) {
			count(skipped, `${row.agent}, ${reason}`);
			continue;
		}
		eligible.push(row);
		count(toCopy, `${row.agent} ${row.kind}`);
	}
	console.log(apply ? "Applying.\n" : "Dry run. Pass --apply to write.\n");
	print("Credentials to copy", toCopy);
	print("Credentials left alone", skipped);
	console.log(
		`People: ${new Set(eligible.map((row) => row.user_id)).size}. Router accounts, one per organization: ${eligible.reduce((sum, row) => sum + row.organizations.length, 0)}.`,
	);
	if (!apply) return source.close();

	const cipher = await routerCipher();
	const router = new SQL(required("ROUTER_DATABASE_URL"));
	const [sample] =
		await router`SELECT encrypted_secret FROM agent_accounts WHERE id::text NOT LIKE ${`${ID_PREFIX}-%`}
			UNION ALL SELECT encrypted_credentials FROM provider_keys LIMIT 1`;
	if (!sample)
		throw new Error(
			"The router has no secret of its own to check its key against. Add an account in the app first.",
		);
	await cipher.check(sample.encrypted_secret);

	const results = new Map<string, number>();
	for (const row of eligible) {
		let value: string;
		try {
			value = decryptAgentCredential(row.encrypted_value, {
				userId: row.user_id,
				agent: row.agent,
			}).trim();
		} catch {
			count(results, "skipped, could not be decrypted");
			continue;
		}
		if (row.kind === "subscription" && !value.startsWith(CLAUDE_TOKEN_PREFIX)) {
			count(results, "skipped, not a setup token");
			continue;
		}
		const secret =
			row.kind === "subscription"
				? { type: "claude_token", token: value }
				: { type: "api_key", key: value };
		const isEmail = row.account_label?.includes("@") ?? false;
		const label = isEmail
			? null
			: (row.account_label?.slice(0, MAX_LABEL) ?? null);
		const [person] = await router`
			INSERT INTO superset_users (id, email, name, updated_at)
			VALUES (${row.user_id}::uuid, ${row.user_email}, ${row.user_name}, ${MADE_HERE_AT}::timestamptz)
			ON CONFLICT (id) DO NOTHING RETURNING id`;
		if (person) count(results, "people created");
		for (const organization of row.organizations) {
			const organizationId = organization.id;
			if (await linkOrganization(router, organization))
				count(results, "organizations created");
			const encrypted = await cipher.encrypt(JSON.stringify(secret));
			const written = await router.begin(async (tx) => {
				await tx`SELECT pg_advisory_xact_lock(hashtext(${`agent_accounts:${organizationId}:${row.user_id}:${row.agent}`}))`;
				return tx`
					INSERT INTO agent_accounts (id, superset_organization_id, superset_user_id, agent, kind, provider, label, email,
						encrypted_secret, secret_hint, is_default, priority, refreshed_at)
					SELECT ${markedId("agent-account", row.id, organizationId)}::uuid, ${organizationId}::uuid, ${row.user_id}::uuid, ${row.agent}, ${row.kind},
						${PROVIDERS[row.agent].provider}, ${label}::text, ${isEmail ? row.account_label : null}::text,
						${encrypted}, ${`…${value.slice(-4)}`}, true, 0, now()
					WHERE NOT EXISTS (
						SELECT 1 FROM agent_accounts
						WHERE superset_organization_id = ${organizationId}::uuid AND superset_user_id = ${row.user_id}::uuid AND agent = ${row.agent}
					)
					RETURNING id`;
			});
			count(
				results,
				written.length ? "accounts written" : "already had an account",
			);
		}
	}
	print("\nRouter", results);
	await Promise.all([source.close(), router.close()]);
}

await main();
