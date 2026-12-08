import { randomUUID } from "node:crypto";
import { db } from "@superset/db/client";
import {
	agentCredentials,
	members,
	organizations,
	users,
} from "@superset/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { decryptAgentCredential } from "../src/router/agent-credential/utils/crypto";

/**
 * Sends the Claude and Codex accounts in `agent_credentials` to Paradev's
 * agent router, which encrypts them with its own key. One-off: remove it, the
 * workflow and ROUTER_IMPORT_TOKEN once the move is done.
 *
 * Nothing is written unless `apply` is checked. Safe to run again: the router
 * skips a person who already has an account for the agent. ChatGPT sign-ins
 * stay, because a refresh token works once and a copy would sign the person
 * out. The router cannot hold gateway keys or custom endpoints.
 *
 * Workflow logs are public, so this prints no counts and no error details. The
 * router keeps the counts.
 */

const IMPORT_URL = "https://router.superset.sh/v1/import/accounts";
const HOSTS = { claude: "api.anthropic.com", codex: "api.openai.com" } as const;
const CLAUDE_TOKEN_PREFIX = "sk-ant-oat01-";
const EVERYONE = "everyone";
const BATCH_SIZE = 25;
const TIMEOUT_MS = 120_000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type RoutedAgent = keyof typeof HOSTS;

/** A failure whose message is safe in a public log. */
class PublicError extends Error {}

/** Read from the event file, because a step's `env` is printed in the log. */
async function readInputs(): Promise<{ apply: boolean; userId: string }> {
	const path = process.env.GITHUB_EVENT_PATH;
	if (!path) throw new PublicError("Run this from its workflow.");
	const { inputs } = (await Bun.file(path).json()) as {
		inputs?: { apply?: boolean | string; user_id?: string };
	};
	const userId = inputs?.user_id?.trim() ?? "";
	if (userId !== EVERYONE && !UUID.test(userId))
		throw new PublicError(`user_id must be a user id or "${EVERYONE}".`);
	return { apply: String(inputs?.apply) === "true", userId };
}

function skipReason(
	row: { kind: string; baseUrl: string | null; provider: string | null },
	agent: RoutedAgent,
): string | null {
	if (row.provider === "manual") return "manual sign-in";
	if (row.provider === "chatgpt") return "ChatGPT sign-in";
	if (row.provider) return "gateway key";
	if (row.baseUrl && URL.parse(row.baseUrl)?.hostname !== HOSTS[agent])
		return "custom endpoint";
	if (agent === "codex" && row.kind === "subscription")
		return "ChatGPT sign-in";
	return null;
}

async function main() {
	const { apply, userId } = await readInputs();
	const token = process.env.ROUTER_IMPORT_TOKEN;
	if (!token) throw new PublicError("ROUTER_IMPORT_TOKEN is not set.");

	const rows = await db
		.select({
			id: agentCredentials.id,
			userId: agentCredentials.userId,
			agent: agentCredentials.agent,
			kind: agentCredentials.kind,
			encryptedValue: agentCredentials.encryptedValue,
			baseUrl: agentCredentials.baseUrl,
			provider: agentCredentials.provider,
			label: agentCredentials.accountLabel,
			email: users.email,
			name: users.name,
		})
		.from(agentCredentials)
		.innerJoin(users, eq(users.id, agentCredentials.userId))
		.where(
			and(
				inArray(agentCredentials.agent, Object.keys(HOSTS)),
				isNull(users.deletedAt),
				isNull(users.deletionRequestedAt),
				userId === EVERYONE ? undefined : eq(agentCredentials.userId, userId),
			),
		);
	if (rows.length === 0)
		throw new PublicError("There are no saved accounts to send.");

	const memberships = await db
		.select({
			userId: members.userId,
			id: organizations.id,
			name: organizations.name,
		})
		.from(members)
		.innerJoin(organizations, eq(organizations.id, members.organizationId))
		.where(
			inArray(members.userId, [...new Set(rows.map((row) => row.userId))]),
		);
	const organizationsOf = new Map<string, { id: string; name: string }[]>();
	for (const { userId: memberId, id, name } of memberships)
		organizationsOf.set(memberId, [
			...(organizationsOf.get(memberId) ?? []),
			{ id, name },
		]);

	const skipped: Record<string, number> = {};
	let decrypted = 0;
	let undecryptable = 0;
	const credentials = rows.flatMap((row) => {
		const agent = row.agent as RoutedAgent;
		const skip = (reason: string) => {
			const key = `${agent}, ${reason}`;
			skipped[key] = (skipped[key] ?? 0) + 1;
			return [];
		};
		const reason = skipReason(row, agent);
		if (reason) return skip(reason);
		const memberOf = organizationsOf.get(row.userId);
		if (!memberOf) return skip("no organization");
		let value: string;
		try {
			value = decryptAgentCredential(row.encryptedValue, {
				userId: row.userId,
				agent,
			}).trim();
			decrypted += 1;
		} catch {
			undecryptable += 1;
			return skip("could not be decrypted");
		}
		if (value.length < 8) return skip("too short");
		if (row.kind === "subscription" && !value.startsWith(CLAUDE_TOKEN_PREFIX))
			return skip("not a setup token");
		return [
			{
				id: row.id,
				user: { id: row.userId, email: row.email, name: row.name },
				organizations: memberOf,
				agent,
				kind: row.kind,
				value,
				label: row.label,
			},
		];
	});

	if (undecryptable > 0 && decrypted === 0)
		throw new PublicError(
			"No account could be decrypted. Check SECRETS_ENCRYPTION_KEY.",
		);

	const runId = randomUUID();
	// An empty first batch still goes out, so the router records what was skipped.
	for (
		let start = 0;
		start === 0 || start < credentials.length;
		start += BATCH_SIZE
	) {
		const response = await fetch(IMPORT_URL, {
			method: "POST",
			redirect: "error",
			headers: {
				"content-type": "application/json",
				"x-router-import-token": token,
			},
			body: JSON.stringify({
				runId,
				dryRun: !apply,
				skipped,
				credentials: credentials.slice(start, start + BATCH_SIZE),
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok)
			throw new PublicError(
				`The router answered ${response.status}. It is safe to run this again.`,
			);
	}
	console.log(apply ? "Done." : "Dry run done. Nothing was written.");
}

try {
	await main();
	process.exit(0);
} catch (error) {
	console.error(error instanceof PublicError ? error.message : "Failed.");
	process.exit(1);
}
