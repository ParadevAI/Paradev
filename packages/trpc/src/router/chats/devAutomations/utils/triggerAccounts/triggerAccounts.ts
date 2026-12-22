import { db } from "@superset/db/client";
import { connections, githubInstallations } from "@superset/db/schema";
import { TRIGGER_KIND_CONNECTOR } from "@superset/shared/automation-triggers";
import { getConnector } from "@superset/shared/connectors";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

const CONNECTORS = Object.values(TRIGGER_KIND_CONNECTOR).filter(
	(connector) => connector !== null,
);

export interface TriggerAccount {
	id: string;
	label: string;
}

export interface TriggerAccounts {
	/** The live accounts a person's triggers of this app can use. */
	of(app: string, userId: string): TriggerAccount[];
	/** The account a trigger listens to: its pinned one, or the person's only one. */
	labelOf(
		trigger: { kind: string; connectionId: string | null },
		userId: string,
	): string | null;
}

/** The organization's connected accounts, read once for all its triggers. */
export async function triggerAccounts(
	organizationId: string,
): Promise<TriggerAccounts> {
	const [rows, installations] = await Promise.all([
		db
			.select({
				id: connections.id,
				connector: connections.connector,
				userId: connections.connectedByUserId,
				nickname: connections.nickname,
				userLabel: connections.externalUserLabel,
				accountLabel: connections.externalAccountLabel,
			})
			.from(connections)
			.where(
				and(
					eq(connections.organizationId, organizationId),
					inArray(connections.connector, CONNECTORS),
					isNull(connections.disconnectedAt),
				),
			)
			.orderBy(asc(connections.createdAt), asc(connections.id)),
		db
			.select({
				id: githubInstallations.id,
				label: githubInstallations.accountLogin,
			})
			.from(githubInstallations)
			.where(
				and(
					eq(githubInstallations.organizationId, organizationId),
					eq(githubInstallations.suspended, false),
				),
			)
			.orderBy(asc(githubInstallations.createdAt), asc(githubInstallations.id)),
	]);
	const accounts = rows.map((row) => ({
		...row,
		label:
			row.nickname ??
			row.userLabel ??
			row.accountLabel ??
			getConnector(row.connector)?.displayName ??
			row.connector,
	}));
	const of = (app: string, userId: string): TriggerAccount[] => {
		if (app === "github") return installations;
		const connector = TRIGGER_KIND_CONNECTOR[app];
		const isPersonal = connector && getConnector(connector)?.scope === "user";
		return accounts
			.filter(
				(row) =>
					row.connector === connector && (!isPersonal || row.userId === userId),
			)
			.map(({ id, label }) => ({ id, label }));
	};
	return {
		of,
		labelOf({ kind, connectionId }, userId) {
			if (connectionId)
				return accounts.find((row) => row.id === connectionId)?.label ?? null;
			const [only, ...others] = of(kind, userId);
			return only && others.length === 0 ? only.label : null;
		},
	};
}
