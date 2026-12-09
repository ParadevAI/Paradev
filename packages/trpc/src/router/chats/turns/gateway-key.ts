import { getVercelOidcToken } from "@vercel/functions/oidc";
import { env } from "../../../env";

/** What the API calls the AI Gateway with: its key, or on Vercel the deployment's own token. */
export async function gatewayKey(): Promise<string | undefined> {
	return (
		env.VERCEL_AI_GATEWAY_KEY ??
		(env.VERCEL_ENV
			? await getVercelOidcToken().catch(() => undefined)
			: undefined)
	);
}
