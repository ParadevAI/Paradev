import { type SQL, sql } from "drizzle-orm";
import { userError } from "../../i18n-error";
import {
	cloudWorkspaceHostId,
	isCloudWorkspaceHostId,
	MAX_HOSTS_PER_USER,
} from "./schema";

export function resolvePublishHostId(
	sandboxCaller: { workspaceId: string } | null | undefined,
	inputHostId: string,
): string {
	if (sandboxCaller) return cloudWorkspaceHostId(sandboxCaller.workspaceId);
	if (isCloudWorkspaceHostId(inputHostId)) {
		throw userError({
			code: "BAD_REQUEST",
			message: "That host id is reserved for cloud workspaces.",
			i18nKey: "serverError.leaderboard.hostIdReservedForCloudWorkspaces",
		});
	}
	return inputHostId;
}

export interface PublishLimiters {
	perHost: (key: string) => Promise<void>;
	perUser: (key: string) => Promise<void>;
}

export async function limitPublish(
	limiters: PublishLimiters,
	userId: string,
	hostId: string,
): Promise<void> {
	await limiters.perHost(`${userId}:${hostId}`);
	await limiters.perUser(userId);
}

interface HostBudgetTx {
	execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }>;
}

/**
 * Both daily tables carry hostId, so counting one lets a factory-only payload
 * mint hosts freely. The participant row is locked first so concurrent
 * publishes cannot each observe a count below the cap and all write.
 * Cloud workspace host ids are only ever written by the server, so they are
 * not counted.
 */
export async function enforceHostBudget(
	tx: HostBudgetTx,
	userId: string,
	hostId: string,
): Promise<void> {
	await tx.execute(
		sql`select 1 from public_profiles where user_id = ${userId} for update`,
	);

	const seen = await tx.execute(sql`
		select count(*)::int as hosts from (
			select host_id from leaderboard_daily
			where user_id = ${userId} and host_id <> ${hostId}
			union
			select host_id from leaderboard_daily_factory
			where user_id = ${userId} and host_id <> ${hostId}
		) hosts
		where not starts_with(hosts.host_id, ${cloudWorkspaceHostId("")})
	`);

	if (Number(seen.rows[0]?.hosts ?? 0) >= MAX_HOSTS_PER_USER) {
		throw userError({
			code: "BAD_REQUEST",
			message: "Too many machines publishing for this account.",
			i18nKey: "serverError.leaderboard.tooManyMachinesPublishing",
		});
	}
}
