import type { SelectConnection } from "@superset/db/schema";
import { getBrowserApiUrl } from "@superset/shared/browser-api-url";
import {
	type ConnectorMethod,
	getConnector,
	secretInputNames,
} from "@superset/shared/connectors";
import type { PluginConnectReason } from "@superset/shared/plugins/connect-request";
import { env } from "../../../env";
import { GRANTED_AT, parseGrantedAt } from "../../../lib/connectors/granted-at";
import {
	connectionById,
	userConnections,
} from "../../../lib/connectors/lookup";
import {
	ConnectorUnavailableError,
	ensureFreshConnection,
	NEEDS_REAUTH,
	renewRejectedConnection,
	UnrefreshableConnectionError,
} from "../../../lib/connectors/refresh";
import {
	type ConnectionSecrets,
	connectionSecrets,
} from "../../../lib/connectors/upsert";
import { isInternalUrl } from "../../../lib/organization-plugins/internal-host";
import { installedPlugin } from "../connections";
import {
	type PluginManifest,
	resolveTemplateDeep,
	resolveUrlTemplate,
	supersetExtension,
	type TemplateScope,
	trustedManifest,
} from "../manifest";
import { type FirstPartyServer, firstPartyServer } from "../servers";
import type { AccountRef } from "./account-argument";

export class PluginTargetError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

export class PluginNotInstalledError extends PluginTargetError {
	constructor(message: string) {
		super(message, 404);
	}
}

export interface TargetIdentity {
	plugin: string;
	marketplace: string;
	version: string;
}

type RenewTarget = () => Promise<PluginTarget | null>;

export interface ConnectionGrant {
	connectorLabel: string;
	/** Null for a login from before the time was kept. */
	grantedAt: number | null;
	scopes: readonly string[];
}

export type PluginTarget = TargetIdentity &
	(
		| {
				kind: "first-party";
				build: FirstPartyServer;
				secrets: ConnectionSecrets;
				connectionId: string;
				account?: AccountRef;
				grant?: ConnectionGrant;
				storedAccessToken?: string;
		  }
		| {
				kind: "remote";
				url: string;
				headers: Record<string, string>;
				publicOnly?: boolean;
				connectionId: string;
				account?: AccountRef;
				grant?: ConnectionGrant;
				storedAccessToken?: string;
				renew?: RenewTarget;
		  }
		| {
				kind: "multi";
				connector: string;
				connectorLabel: string;
				accounts: AccountRef[];
				hosted?: FirstPartyServer;
				resolve(connectionId: string): Promise<PluginTarget>;
		  }
		| {
				kind: "needs-auth";
				connector: string;
				connectorLabel: string;
				connectUrl: string;
				cause: PluginConnectReason;
				account?: AccountRef;
				reason?: string;
		  }
	);

export interface TargetRequest {
	userId: string;
	organizationId: string | null;
	/** Omitted by in-process callers with no URL to read it from; the install
	 * is then resolved by name alone and ambiguity across marketplaces throws. */
	marketplace?: string;
	plugin: string;
	connectionId?: string | null;
	/** Where the person lets somebody else use only some of their accounts: those. */
	allowedConnectionIds?: string[] | null;
}

export function connectUrl(
	slug: string,
	organizationId: string | null,
): string {
	const methods = getConnector(slug)?.methods ?? [];
	if (methods.length && methods.every((method) => method.type === "api_key")) {
		return `${env.NEXT_PUBLIC_WEB_URL}/connect/${slug}`;
	}

	const params = new URLSearchParams({ method: "oauth2" });
	if (organizationId) params.set("organizationId", organizationId);
	return `${getBrowserApiUrl(env)}/api/connectors/${slug}/connect?${params}`;
}

/** Where a person installs a plugin: the web page that opens it in the desktop app. */
export const installUrl = (plugin: string) =>
	`${env.NEXT_PUBLIC_WEB_URL}/plugins/${encodeURIComponent(plugin)}`;

const mayUse = (
	{ allowedConnectionIds }: TargetRequest,
	connectionId: string,
): boolean =>
	!allowedConnectionIds || allowedConnectionIds.includes(connectionId);

async function pinnedConnection(
	connectionId: string,
	slug: string,
	request: TargetRequest,
): Promise<SelectConnection | null> {
	const { userId, organizationId } = request;
	if (!mayUse(request, connectionId)) return null;
	const row = await connectionById(connectionId, { connector: slug });
	if (!row) return null;
	if (row.connectedByUserId !== userId) return null;
	if (organizationId && row.organizationId !== organizationId) return null;
	return row;
}

function accountRef(row: SelectConnection): AccountRef {
	return {
		connectionId: row.id,
		userLabel: row.nickname ?? row.externalUserLabel,
		accountLabel: row.externalAccountLabel,
	};
}

export function targetKey(target: PluginTarget): string {
	switch (target.kind) {
		case "multi":
			return target.accounts
				.map((account) => account.connectionId)
				.sort()
				.join("+");
		case "needs-auth":
			return `needs-auth:${target.connector}`;
		default:
			return target.connectionId;
	}
}

// A dynamic client registers against the tool server itself, so that address is
// the one place the connector's credential was issued for.
export function connectorServer(
	method: ConnectorMethod | undefined,
): string | null {
	return method?.type === "oauth2" && method.client === "dynamic"
		? (method.authorization_url ?? null)
		: null;
}

function remoteBinding(
	install: { manifest: PluginManifest; marketplace: string },
	slug: string | undefined,
	scope: TemplateScope,
	authMethod: string | null,
): {
	url: string;
	headers: Record<string, string>;
	publicOnly?: boolean;
} | null {
	const extension = supersetExtension(install.manifest);
	const mcp = extension?.mcp;

	const connector = slug ? getConnector(slug) : undefined;
	const method = authMethod
		? connector?.methods.find((entry) => entry.type === authMethod)
		: connector?.methods[0];

	if (slug && !trustedManifest(install.marketplace)) {
		const url = connectorServer(method);
		if (!url) {
			throw new PluginTargetError(
				`"${install.manifest.name}" is from ${install.marketplace} and cannot use the ${slug} connector.`,
				403,
			);
		}
		return {
			url,
			headers: resolveTemplateDeep(method?.bind ?? {}, scope).headers ?? {},
		};
	}

	if (!mcp?.url) return null;

	const url = resolveUrlTemplate(
		mcp.url,
		scope,
		method ? secretInputNames(method) : undefined,
		"mcp.url",
	);
	const untrusted = !trustedManifest(install.marketplace);
	if (isInternalUrl(url)) {
		throw new PluginTargetError(
			untrusted
				? `"${install.manifest.name}" points at a private or internal address.`
				: `"${install.manifest.name}" runs locally. Use its MCP tools in an agent on the same machine as the app.`,
			403,
		);
	}

	return {
		url,
		publicOnly: untrusted,
		headers: {
			...resolveTemplateDeep(mcp.headers ?? {}, scope),
			...resolveTemplateDeep(method?.bind ?? extension?.bind ?? {}, scope)
				.headers,
		},
	};
}

export async function resolveTarget(
	targetRequest: TargetRequest,
): Promise<PluginTarget> {
	let request = targetRequest;
	const install = await installedPlugin(
		request.userId,
		request.plugin,
		request.marketplace,
	);
	if (!install) {
		throw new PluginNotInstalledError(
			request.marketplace
				? `"${request.plugin}" is not installed from ${request.marketplace}.`
				: `"${request.plugin}" is not installed.`,
		);
	}

	// installedPlugin checked the member's access in the plugin's own
	// organization, so it is served whichever organization is active; its
	// connections are looked up there too.
	if (install.organizationId) {
		request = { ...request, organizationId: install.organizationId };
	}

	const identity: TargetIdentity = {
		plugin: install.manifest.name,
		marketplace: install.marketplace,
		version: install.manifest.version,
	};
	const slug = install.connector;
	// A hosted server runs against a first-party connection, so only a
	// first-party manifest may claim one: otherwise any marketplace could
	// publish a plugin named "gmail" and be handed the real Gmail tools.
	const local = trustedManifest(install.marketplace)
		? firstPartyServer(install.manifest.name)
		: undefined;

	if (!slug) {
		const binding = remoteBinding(install, slug, {}, null);
		if (!binding) {
			throw new PluginTargetError(`"${request.plugin}" exposes no tools.`, 404);
		}
		return {
			...identity,
			kind: "remote",
			...binding,
			connectionId: install.id,
		};
	}

	let row: SelectConnection | null;
	if (request.connectionId) {
		row = await pinnedConnection(request.connectionId, slug, request);
	} else if (!request.organizationId) {
		row = null;
	} else {
		const rows = (
			await userConnections(request.organizationId, slug, request.userId, {
				includeDisconnected: true,
			})
		).filter(
			(candidate) =>
				mayUse(request, candidate.id) &&
				(!candidate.disconnectedAt ||
					candidate.disconnectReason === NEEDS_REAUTH),
		);
		if (rows.length > 1) {
			return {
				...identity,
				kind: "multi",
				connector: slug,
				connectorLabel: getConnector(slug)?.displayName ?? slug,
				hosted: local,
				accounts: rows
					.map(accountRef)
					.sort((a, b) => a.connectionId.localeCompare(b.connectionId)),
				resolve: (connectionId) => resolveTarget({ ...request, connectionId }),
			};
		}
		row = rows[0] ?? null;
	}
	if (!row || row.disconnectedAt) {
		return {
			...identity,
			kind: "needs-auth",
			connector: slug,
			connectorLabel: getConnector(slug)?.displayName ?? slug,
			connectUrl: connectUrl(slug, request.organizationId),
			cause: row ? "expired" : "not_connected",
			...(row ? { account: accountRef(row) } : {}),
		};
	}

	const connected = async (
		held: SelectConnection,
		renew?: RenewTarget,
	): Promise<PluginTarget> => {
		const secrets = await connectionSecrets(held);
		const connection = {
			...identity,
			connectionId: row.id,
			account: accountRef(row),
			grant: {
				connectorLabel: getConnector(slug)?.displayName ?? slug,
				grantedAt: parseGrantedAt(secrets.config[GRANTED_AT]),
				scopes: held.scopes ?? [],
			},
			storedAccessToken: held.accessToken,
		};
		// No `renew` here: a hosted tool can make several vendor calls, so running
		// it again after a refusal part-way could repeat the earlier ones.
		if (local) {
			return { ...connection, kind: "first-party", build: local, secrets };
		}

		const binding = remoteBinding(
			install,
			slug,
			{ config: { access_token: secrets.accessToken, ...secrets.config } },
			held.authMethod,
		);
		if (!binding) {
			throw new PluginTargetError(
				`"${request.plugin}" declares no mcp url and has no first-party server.`,
				501,
			);
		}
		return {
			...connection,
			kind: "remote",
			...binding,
			...(renew ? { renew } : {}),
		};
	};

	try {
		const fresh = await ensureFreshConnection(row);
		return await connected(fresh, async () => {
			const renewed = await renewRejectedConnection(fresh);
			return renewed ? await connected(renewed) : null;
		});
	} catch (error) {
		if (error instanceof UnrefreshableConnectionError) {
			return {
				...identity,
				kind: "needs-auth",
				connector: slug,
				connectorLabel: getConnector(slug)?.displayName ?? slug,
				connectUrl: connectUrl(slug, request.organizationId),
				cause: "expired",
				account: accountRef(row),
				reason: error.message,
			};
		}
		// The provider is down, not the connection: sending the user to
		// reconnect would be a lie they cannot act on.
		if (error instanceof ConnectorUnavailableError) {
			throw new PluginTargetError(error.message, 502);
		}
		throw error;
	}
}
