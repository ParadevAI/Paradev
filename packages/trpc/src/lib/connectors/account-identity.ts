import type { ConnectorMethod } from "@superset/shared/connectors";

/** RFC 6749 `token_type` names the kind of token, so it cannot tell two accounts apart. */
export function identifiesAccount(
	method: ConnectorMethod | undefined,
): boolean {
	const probe = method?.identity;
	return (
		!probe ||
		"url" in probe ||
		"mcp" in probe ||
		probe.account.id !== "$.token_type"
	);
}
