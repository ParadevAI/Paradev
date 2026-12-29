import { db, dbWs } from "@superset/db/client";
import {
	connections,
	type IntegrationConfig,
	organizationPlugins,
	pages,
	pageToolGrants,
	pluginInstalls,
	type SelectConnection,
	users,
} from "@superset/db/schema";
import type { Connector } from "@superset/shared/connectors";
import { and, eq, inArray, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import { takeBackLostPlugins } from "../../router/chats/lentPlugins/takeBack";
import {
	decryptOptional,
	decryptSecret,
	encryptOptional,
	encryptSecret,
} from "../../router/plugins/crypto";
import { installConnector } from "../../router/plugins/manifest";
import { lockCredentialOwner } from "../lock-credential-owner";
import { identifiesAccount } from "./account-identity";
import { GRANTED_AT } from "./granted-at";
import type { ConnectorIdentity, ConnectorTokens } from "./index";
import { userConnection } from "./lookup";
import {
	type ConnectorTx,
	liveConnectionIds,
	pinTriggersToExistingAccount,
} from "./trigger-pins";

export type ConnectionConflict = {
	ownerEmail: string | null;
	ownerOrganizationId: string | null;
};

// Their inbound events resolve to one org, so a second org on the same
// account would take over the first org's events.
const SINGLE_ORG_CONNECTORS: ReadonlySet<string> = new Set([
	"slack",
	"microsoft_teams",
	"sentry",
]);

export async function connectionConflict(
	connector: string,
	externalAccountId: string,
	organizationId: string,
): Promise<ConnectionConflict | null> {
	const [conflict] = await db
		.select({
			email: users.email,
			organizationId: connections.organizationId,
		})
		.from(connections)
		.innerJoin(users, eq(users.id, connections.connectedByUserId))
		.where(
			and(
				eq(connections.connector, connector),
				eq(connections.externalAccountId, externalAccountId),
				isNull(connections.disconnectedAt),
				ne(connections.organizationId, organizationId),
			),
		)
		.limit(1);
	return conflict
		? {
				ownerEmail: conflict.email,
				ownerOrganizationId: conflict.organizationId,
			}
		: null;
}

export type UpsertConnectionResult =
	| { conflict: ConnectionConflict }
	| { conflict?: undefined; connectionId: string; isReconnect: boolean };

export async function upsertConnection(input: {
	connector: Connector;
	slug: string;
	authMethod: string;
	authorizedAt?: Date;
	organizationId: string;
	userId: string;
	tokens: ConnectorTokens;
	identity: ConnectorIdentity;
	/** Plaintext per-connection state, written on insert and on reconnect. */
	state?: IntegrationConfig;
	/** Overrides `state` on the update path (Google merges sync state in SQL). */
	stateOnUpdate?: SQL;
	/** On reconnect, the live row keeps its access and refresh tokens when this returns true. */
	keepAccessToken?: (current: ConnectionSecrets) => boolean;
}): Promise<UpsertConnectionResult> {
	const { connector, slug, organizationId, userId, tokens, identity } = input;

	if (SINGLE_ORG_CONNECTORS.has(slug)) {
		const conflict = await connectionConflict(
			slug,
			identity.account.id,
			organizationId,
		);
		if (conflict) {
			console.warn(`[connectors/${slug}] account already linked`, {
				organizationId,
				userId,
				externalAccountId: identity.account.id,
				ownerOrganizationId: conflict.ownerOrganizationId,
			});
			return { conflict };
		}
	}

	const ownerKind = connector.scope;
	const target =
		ownerKind === "org"
			? {
					target: [connections.organizationId, connections.connector],
					targetWhere: sql`${connections.ownerKind} = 'org'`,
				}
			: {
					target: [
						connections.organizationId,
						connections.connector,
						connections.connectedByUserId,
						connections.externalAccountId,
					],
					targetWhere: sql`${connections.ownerKind} = 'user'`,
				};

	// Encryption first: it is CPU-bound and touches no database, so holding a
	// transaction open across it would only lengthen the lock.
	const accessToken = await encryptSecret(tokens.accessToken);
	const refreshToken = await encryptOptional(tokens.refreshToken);
	const config = await encryptStored({
		...tokens.stored,
		[GRANTED_AT]: Date.now(),
	});

	// The prior-account read, the write, and the pin that depends on the
	// difference between them commit together. Split apart, a failed pin left
	// the new account connected with every existing trigger still unpinned —
	// matching both accounts — and the retry could not repair it, because by
	// then the new row is in `previousConnectionIds` and the transition it
	// keys on has already happened.
	return dbWs.transaction(async (tx) => {
		if (ownerKind === "user")
			await lockCredentialOwner(tx, userId, input.authorizedAt);
		const previousConnectionIds =
			ownerKind === "user"
				? await liveConnectionIds(organizationId, slug, userId, tx)
				: [];

		const current = input.keepAccessToken
			? await liveRowTokens(tx, {
					organizationId,
					slug,
					ownerKind,
					userId,
					externalAccountId: identity.account.id,
				})
			: null;
		const kept =
			current && input.keepAccessToken?.(await connectionSecrets(current))
				? current
				: null;
		const tokensOnUpdate = kept
			? {
					accessToken: kept.accessToken,
					refreshToken: kept.refreshToken,
					tokenExpiresAt: kept.tokenExpiresAt,
					config: {
						...config,
						[GRANTED_AT]: kept.config?.[GRANTED_AT] ?? null,
					},
				}
			: {
					authMethod: input.authMethod,
					accessToken,
					refreshToken,
					tokenExpiresAt: tokens.expiresAt,
					config,
				};

		const [row] = await tx
			.insert(connections)
			.values({
				organizationId,
				connectedByUserId: userId,
				connector: slug,
				ownerKind,
				authMethod: input.authMethod,
				accessToken,
				refreshToken,
				tokenExpiresAt: tokens.expiresAt,
				scopes: tokens.scopes,
				oauthClientId: tokens.clientId ?? null,
				externalAccountId: identity.account.id,
				externalAccountLabel: identity.account.label,
				externalUserId: identity.user?.id ?? null,
				externalUserLabel: identity.user?.label ?? null,
				config,
				state: input.state ?? null,
				disconnectedAt: null,
				disconnectReason: null,
			})
			.onConflictDoUpdate({
				...target,
				set: {
					...tokensOnUpdate,
					scopes: tokens.scopes,
					oauthClientId: tokens.clientId ?? null,
					externalAccountLabel: identity.account.label,
					externalUserId: identity.user?.id ?? null,
					...(input.stateOnUpdate
						? { state: input.stateOnUpdate }
						: input.state !== undefined
							? { state: input.state }
							: {}),
					disconnectedAt: null,
					disconnectReason: null,
				},
			})
			.returning({ id: connections.id, inserted: sql<boolean>`(xmax = 0)` });

		if (!row)
			return { conflict: { ownerEmail: null, ownerOrganizationId: null } };

		const grantReplaced =
			!row.inserted && tokensOnUpdate.accessToken === accessToken;
		if (
			grantReplaced &&
			!identifiesAccount(
				connector.methods.find((method) => method.type === input.authMethod),
			)
		) {
			await dropPageGrants(tx, {
				organizationId,
				userId,
				connector: slug,
				connectionId: row.id,
			});
			await takeBackLostPlugins({
				organizationId,
				userId,
				connectionId: row.id,
			});
		}

		if (ownerKind === "user") {
			await pinTriggersToExistingAccount({
				organizationId,
				connector: slug,
				userId,
				previousConnectionIds,
				connectionId: row.id,
				tx,
			});
		}

		return { connectionId: row.id, isReconnect: !row.inserted };
	});
}

async function dropPageGrants(
	tx: ConnectorTx,
	grant: {
		organizationId: string;
		userId: string;
		connector: string;
		connectionId: string;
	},
): Promise<void> {
	const installs = await tx
		.select({
			pluginName: pluginInstalls.pluginName,
			marketplace: pluginInstalls.marketplace,
			organizationId: pluginInstalls.organizationId,
			manifest: sql<unknown>`coalesce(${organizationPlugins.manifest}, ${pluginInstalls.manifest})`,
		})
		.from(pluginInstalls)
		.leftJoin(
			organizationPlugins,
			eq(organizationPlugins.id, pluginInstalls.organizationPluginId),
		)
		.where(eq(pluginInstalls.userId, grant.userId));
	const plugins = [
		...new Set(
			installs
				.filter(
					(install) =>
						(install.organizationId ?? grant.organizationId) ===
							grant.organizationId &&
						installConnector(install) === grant.connector,
				)
				.map((install) => install.pluginName),
		),
	];

	await tx
		.delete(pageToolGrants)
		.where(
			and(
				eq(pageToolGrants.userId, grant.userId),
				or(
					eq(pageToolGrants.connectionId, grant.connectionId),
					plugins.length
						? and(
								isNull(pageToolGrants.connectionId),
								inArray(pageToolGrants.plugin, plugins),
								sql`${pageToolGrants.pageId} in (select ${pages.id} from ${pages} where ${pages.organizationId} = ${grant.organizationId})`,
							)
						: undefined,
				),
			),
		);
}

async function liveRowTokens(
	tx: ConnectorTx,
	row: {
		organizationId: string;
		slug: string;
		ownerKind: "user" | "org";
		userId: string;
		externalAccountId: string;
	},
) {
	const [current] = await tx
		.select({
			accessToken: connections.accessToken,
			refreshToken: connections.refreshToken,
			tokenExpiresAt: connections.tokenExpiresAt,
			config: connections.config,
		})
		.from(connections)
		.where(
			and(
				eq(connections.organizationId, row.organizationId),
				eq(connections.connector, row.slug),
				eq(connections.ownerKind, row.ownerKind),
				isNull(connections.disconnectedAt),
				...(row.ownerKind === "user"
					? [
							eq(connections.connectedByUserId, row.userId),
							eq(connections.externalAccountId, row.externalAccountId),
						]
					: []),
			),
		)
		.for("update");
	return current ?? null;
}

async function encryptStored(
	stored: Record<string, unknown>,
): Promise<Record<string, string | null>> {
	const keys = Object.keys(stored);
	const entries = await Promise.all(
		keys.map(async (key) => {
			const value = stored[key];
			return [
				key,
				value === undefined || value === null
					? null
					: await encryptSecret(String(value)),
			] as const;
		}),
	);
	return Object.fromEntries(entries);
}

export interface ConnectionSecrets {
	accessToken: string;
	refreshToken: string | null;
	config: Record<string, string | null>;
}

export async function connectionSecrets(row: {
	accessToken: string;
	refreshToken: string | null;
	config: unknown;
}): Promise<ConnectionSecrets> {
	const stored = (row.config ?? {}) as Record<string, string | null>;
	const entries = await Promise.all(
		Object.entries(stored).map(
			async ([key, value]) => [key, await decryptOptional(value)] as const,
		),
	);
	return {
		accessToken: await decryptSecret(row.accessToken),
		refreshToken: await decryptOptional(row.refreshToken),
		config: Object.fromEntries(entries),
	};
}

export async function activeConnection(
	userId: string,
	connector: string,
	organizationId: string | null,
): Promise<SelectConnection | null> {
	if (!organizationId) return null;
	// Same lookup as `userConnection`, and it must stay the same: two live rows
	// for one account is a conflict wherever it is found, not a pick.
	return userConnection(organizationId, connector, userId);
}
