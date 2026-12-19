import { buildHostRoutingKey } from "@superset/shared/host-routing";
import type { ApiClient } from "../api-client";
import { jwtForApiKey } from "../api-key-jwt";
import { getRelayUrl } from "./relay-url";

const RELAY_PRESENCE_BATCH = 50;

/**
 * Online state per host id, read from the relay with the user's own token so
 * the API does not have to. Null when it cannot be read here: a cloud
 * workspace has no token the relay's presence route accepts.
 */
export async function readRelayPresence(options: {
	api: ApiClient;
	bearer: string;
	organizationId: string;
	hostIds: string[];
	fetchImpl?: typeof fetch;
}): Promise<Record<string, boolean> | null> {
	const { bearer, organizationId, hostIds, fetchImpl = fetch } = options;
	if (!bearer) return null;
	if (hostIds.length === 0) return {};
	try {
		const [relayUrl, jwt] = await Promise.all([
			getRelayUrl(options.api),
			jwtForApiKey(bearer, fetchImpl),
		]);
		const answered: Record<string, { online: boolean }> = {};
		for (let i = 0; i < hostIds.length; i += RELAY_PRESENCE_BATCH) {
			const keys = hostIds
				.slice(i, i + RELAY_PRESENCE_BATCH)
				.map((hostId) => buildHostRoutingKey(organizationId, hostId));
			const response = await fetchImpl(
				`${relayUrl}/presence?hostIds=${encodeURIComponent(keys.join(","))}`,
				{
					headers: { Authorization: `Bearer ${jwt}` },
					signal: AbortSignal.timeout(5_000),
				},
			);
			if (!response.ok) return null;
			const body = (await response.json()) as {
				hosts: Record<string, { online: boolean }>;
			};
			Object.assign(answered, body.hosts);
		}
		return Object.fromEntries(
			hostIds.map((hostId) => [
				hostId,
				answered[buildHostRoutingKey(organizationId, hostId)]?.online ?? false,
			]),
		);
	} catch {
		return null;
	}
}
