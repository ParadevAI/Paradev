import { CLIError } from "@superset/cli-framework";

export function toIsoDateTime(
	value: string | null | undefined,
): string | undefined {
	if (!value) return undefined;
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) {
		throw new CLIError(
			`Invalid --dtstart: ${value}`,
			"Pass an ISO 8601 date, e.g. 2026-01-01T09:00:00Z",
		);
	}
	return date.toISOString();
}
