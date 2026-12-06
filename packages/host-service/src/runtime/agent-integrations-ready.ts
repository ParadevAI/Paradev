let ready: Promise<unknown> | null = null;

export function setAgentIntegrationsReady(promise: Promise<unknown>): void {
	ready = promise;
}

/** Resolves at once when provisioning never started (desktop-spawned hosts, tests). */
export async function waitForAgentIntegrations(): Promise<void> {
	await ready;
}
