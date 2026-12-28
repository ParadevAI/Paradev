import { CLIError } from "@superset/cli-framework";
import type { AppRouter as HostServiceRouter } from "@superset/host-service/trpc";
import { getHostId } from "@superset/shared/host-info";
import {
	buildHostRoutingKey,
	CLOUD_HOST_ID,
	SUPERSET_LAUNCH_SOURCE_HEADER,
	SUPERSET_USER_ID_HEADER,
} from "@superset/shared/host-routing";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import SuperJSON from "superjson";
import type { ApiClient } from "../api-client";
import { jwtForApiKey } from "../api-key-jwt";
import { isProcessAlive, readManifest } from "../host/manifest";
import { getRelayUrl } from "../host/relay-url";
import { readJwtSubject } from "./readJwtSubject";

// Node answers 431 when the request line and headers are more than 16 KiB.
// The other half is for the headers.
export const HOST_MAX_URL_LENGTH = 8_192;

export type HostServiceClient = ReturnType<
	typeof createTRPCClient<HostServiceRouter>
>;

/** Base WebSocket origin + auth token for the host's WS routes (terminals, CDP). */
export interface HostWsEndpoint {
	/** e.g. `ws://127.0.0.1:5123` (local) or `wss://relay/hosts/<key>` (remote). */
	baseWsUrl: string;
	/** Passed as the `?token=` query param on WS routes. */
	token: string;
}

export type ResolvedHostTarget = {
	/** `cloud`: host-service inside a cloud workspace's sandbox, through the gate. */
	kind: "local" | "remote" | "cloud";
	hostId: string;
	client: HostServiceClient;
	ws: HostWsEndpoint;
};

export interface ResolveHostTargetOptions {
	/**
	 * Always a concrete host id — callers decide explicitly (requireHostTarget,
	 * a resource's hostId, or getHostId() when local is the documented
	 * behavior). There is deliberately no implicit local fallback.
	 */
	requestedHostId: string;
	organizationId: string;
	userJwt: string;
	/** Resolves the relay a remote host is on; unused for local targets. */
	api: ApiClient;
	/** Trades an API key for a user JWT. */
	fetchImpl?: typeof fetch;
}

export async function resolveHostTarget(
	options: ResolveHostTargetOptions,
): Promise<ResolvedHostTarget> {
	const localHostId = getHostId();
	const targetHostId = options.requestedHostId;

	if (targetHostId === localHostId) {
		const manifest = readManifest(options.organizationId);
		if (!manifest) {
			throw new CLIError(
				"Host service for this machine isn't running",
				"Run: paradev start",
			);
		}
		if (!isProcessAlive(manifest.pid)) {
			throw new CLIError(
				"Host service manifest is stale (recorded PID is dead)",
				"Run: paradev start",
			);
		}
		return {
			kind: "local",
			hostId: localHostId,
			client: createTRPCClient<HostServiceRouter>({
				links: [
					httpBatchLink({
						url: `${manifest.endpoint}/trpc`,
						maxURLLength: HOST_MAX_URL_LENGTH,
						transformer: SuperJSON,
						headers: async ({ opList }) => {
							const jwt = await jwtForApiKey(
								options.userJwt,
								options.fetchImpl,
							).catch((error) => {
								if (opList.some((op) => op.type !== "query")) throw error;
								return "";
							});
							const userId = readJwtSubject(jwt);
							return {
								Authorization: `Bearer ${manifest.authToken}`,
								"x-superset-client-machine-id": localHostId,
								[SUPERSET_LAUNCH_SOURCE_HEADER]: "cli",
								// Names the user to the local host so it can stamp
								// createdByUserId; the relay does this for remote hosts.
								...(userId ? { [SUPERSET_USER_ID_HEADER]: userId } : {}),
							};
						},
					}),
				],
			}),
			ws: {
				baseWsUrl: manifest.endpoint.replace(/^http/, "ws"),
				token: manifest.authToken,
			},
		};
	}

	if (targetHostId.toLowerCase() === CLOUD_HOST_ID) {
		throw new CLIError(
			"`--host cloud` is not one host: each cloud workspace runs its own",
			"Name the workspace: `paradev snapshot --host cloud --workspace <id>`, or a workspace command such as `paradev sessions list --workspace <id>`",
		);
	}

	const routingKey = buildHostRoutingKey(options.organizationId, targetHostId);
	const relayUrl = await getRelayUrl(options.api);
	const userJwt = await jwtForApiKey(options.userJwt, options.fetchImpl);
	return {
		kind: "remote",
		hostId: targetHostId,
		client: createTRPCClient<HostServiceRouter>({
			links: [
				httpBatchLink({
					url: `${relayUrl}/hosts/${routingKey}/trpc`,
					maxURLLength: HOST_MAX_URL_LENGTH,
					transformer: SuperJSON,
					// A cloud workspace has no bearer; its firewall adds its credential.
					headers: {
						...(userJwt ? { Authorization: `Bearer ${userJwt}` } : {}),
						"x-superset-client-machine-id": localHostId,
						[SUPERSET_LAUNCH_SOURCE_HEADER]: "cli",
					},
				}),
			],
		}),
		ws: {
			baseWsUrl: `${relayUrl.replace(/^http/, "ws")}/hosts/${routingKey}`,
			token: userJwt,
		},
	};
}
