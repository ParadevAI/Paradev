export function configChangeSummary(
	environment: { id: string; name: string; config: string | null },
	key: string,
): string {
	const rebuild = `paradev environments rebuild ${environment.id}`;
	return environment.config === null
		? `Cleared ${environment.name}'s config; the cloud reads the primary repository's .paradev/config.toml again. Run ${rebuild} to build from it`
		: `Changed ${key} on ${environment.name}; run ${rebuild} to build it with this config`;
}
