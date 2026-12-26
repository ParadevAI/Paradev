/** Which credential a forward presents: the relay token, or a gate host's own ticket. */
export class ForwardTokens {
	private readonly hostTokens = new Map<string, string>();
	// Gate hosts never get the relay token, even when their ticket is missing.
	private readonly gateHosts = new Set<string>();

	constructor(private readonly getRelayToken: () => Promise<string | null>) {}

	setHostToken(hostUrl: string, token: string | null): void {
		this.gateHosts.add(hostUrl);
		if (token) this.hostTokens.set(hostUrl, token);
		else this.hostTokens.delete(hostUrl);
	}

	markGateHost(hostUrl: string): void {
		this.gateHosts.add(hostUrl);
	}

	async tokenFor(hostUrl: string): Promise<string | null> {
		return this.gateHosts.has(hostUrl)
			? (this.hostTokens.get(hostUrl) ?? null)
			: this.getRelayToken();
	}

	/** Sign-out: no ticket of the person who left survives. The relay token follows the stored session. */
	clearCredentials(): void {
		this.hostTokens.clear();
	}
}
