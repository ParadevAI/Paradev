/**
 * Seeds the stand-in workspaces and their stored chats on this worktree's Neon
 * branch. Workspace rows go in by SQL, because the API makes one only with a
 * real sandbox; the chats go through `chatHistory.push`, as a box sends them.
 *
 *   bun scripts/chat-open/seed.ts
 *   bun scripts/chat-open/seed.ts --delete
 */
import { randomUUID } from "node:crypto";
import superjson from "superjson";
import { openSql } from "./bun-runtime";
import { chatEvents, firstPageBytes, type SeedEvent } from "./content";
import {
	STAND_IN_CHATS,
	STAND_IN_ENVIRONMENT_ID,
	STAND_IN_HARNESS,
} from "./fixtures";
import { applyWorktreeEnv, ownDatabaseUrl } from "./worktree-env";

const MAX_PUSH_BYTES = 900 * 1024;
const MAX_PUSH_EVENTS = 500;

function batches(events: readonly SeedEvent[]): SeedEvent[][] {
	const out: SeedEvent[][] = [[]];
	let bytes = 0;
	for (const event of events) {
		const size = Buffer.byteLength(JSON.stringify(event));
		const current = out.at(-1) as SeedEvent[];
		if (
			current.length > 0 &&
			(bytes + size > MAX_PUSH_BYTES || current.length >= MAX_PUSH_EVENTS)
		) {
			out.push([event]);
			bytes = size;
		} else {
			current.push(event);
			bytes += size;
		}
	}
	return out;
}

applyWorktreeEnv();
const { signIn } = await import("../e2e/dev-session");
const databaseUrl = ownDatabaseUrl();
const api = process.env.NEXT_PUBLIC_API_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(api).hostname))
	throw new Error("NEXT_PUBLIC_API_URL is not local");
const deleting = process.argv.includes("--delete");
const account = deleting ? null : await signIn();
const sql = openSql(databaseUrl);
const workspaceIds = STAND_IN_CHATS.map((chat) => chat.workspaceId);
const sessionIds = STAND_IN_CHATS.map((chat) => chat.sessionId);

await sql`delete from chat_sessions where id in ${sql(sessionIds)}`;
await sql`delete from cloud_workspaces where id in ${sql(workspaceIds)}`;
await sql`delete from environments where id = ${STAND_IN_ENVIRONMENT_ID}`;

if (account) {
	const { cookie, organizationId } = account;
	const [user] =
		await sql`select id from auth.users where email = 'admin@local.test'`;
	if (!user) throw new Error("No Local Admin; run db:seed-dev");
	await sql`insert into environments (id, organization_id, name, source_kind, source_ref, bundle_sha, created_by_user_id)
		values (${STAND_IN_ENVIRONMENT_ID}, ${organizationId}, 'chat-open-stand-in', 'image', 'stand-in', 'stand-in', ${user.id})`;
	for (const chat of STAND_IN_CHATS) {
		await sql`insert into cloud_workspaces (id, organization_id, name, branch, base_branch, provider_sandbox_id, status, visibility, environment_id, created_by_user_id)
			values (${chat.workspaceId}, ${organizationId}, ${chat.name}, ${chat.name}, 'main', ${`stand-in-${chat.workspaceId}`}, 'asleep', 'just_me', ${STAND_IN_ENVIRONMENT_ID}, ${user.id})`;
		const epoch = randomUUID();
		const events = chatEvents(chat.size);
		const lastSeq = events.length + 1;
		const session: SeedEvent = {
			seq: lastSeq,
			ts: Date.now(),
			event: {
				type: "session",
				session: {
					status: "idle",
					harness: STAND_IN_HARNESS,
					title: chat.name,
					harnessSessionId: chat.harnessSessionId,
				},
			},
		};
		for (const batch of batches([...events, session])) {
			const response = await fetch(`${api}/api/trpc/chatHistory.push`, {
				method: "POST",
				headers: { "content-type": "application/json", cookie },
				body: JSON.stringify(
					superjson.serialize({
						sessionId: chat.sessionId,
						workspaceId: chat.workspaceId,
						harness: STAND_IN_HARNESS,
						harnessSessionId: chat.harnessSessionId,
						epoch,
						events: batch,
					}),
				),
			});
			if (!response.ok)
				throw new Error(
					`push ${chat.name}: ${response.status} ${(await response.text()).slice(0, 300)}`,
				);
		}
		console.log(
			`${chat.name}: ${events.length} events, first page about ${Math.round(firstPageBytes(events) / 1024)} KB`,
		);
	}
}
await sql.close();
