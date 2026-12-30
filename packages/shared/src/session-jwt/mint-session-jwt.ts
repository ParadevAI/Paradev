export const SESSION_REJECTED_ERROR_NAME = "SessionRejectedError";

/** Asks the API for a JWT for this session token or API key. */
export async function mintSessionJwt(args: {
	apiUrl: string;
	sessionToken: string;
	timeoutMs: number;
}): Promise<string> {
	// better-auth's apiKey plugin reads `sk_live_…` from x-api-key, not
	// Authorization: Bearer.
	const response = await fetch(`${args.apiUrl}/api/auth/token`, {
		headers: args.sessionToken.startsWith("sk_live_")
			? { "x-api-key": args.sessionToken }
			: { Authorization: `Bearer ${args.sessionToken}` },
		signal: AbortSignal.timeout(args.timeoutMs),
	});
	if (!response.ok) {
		const error = new Error(`Failed to mint JWT: ${response.status}`);
		if (response.status === 401) error.name = SESSION_REJECTED_ERROR_NAME;
		throw error;
	}
	const data = (await response.json()) as { token?: unknown };
	if (typeof data.token !== "string" || !data.token) {
		throw new Error("Failed to mint JWT: the response has no token");
	}
	return data.token;
}
