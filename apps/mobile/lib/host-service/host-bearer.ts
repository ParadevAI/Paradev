export function hostBearer(
	hostUrl: string,
	{
		relayUrl,
		sandboxToken,
		jwt,
	}: {
		relayUrl: () => string;
		sandboxToken: string | null;
		jwt: string | null;
	},
): string | null {
	if (sandboxToken) return sandboxToken;
	return hostUrl.startsWith(`${relayUrl()}/hosts/`) ? jwt : null;
}
