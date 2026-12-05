import {
	type BaseTransportOptions,
	makeMultiplexedTransport,
	type Transport,
} from "@sentry/core";

export function sazabiSentryTransport<TO extends BaseTransportOptions>(
	makeTransport: (options: TO) => Transport,
	sentryDsn: string | undefined,
	sazabiDsn: string | undefined,
): { transport?: (options: TO) => Transport } {
	if (!sentryDsn || !sazabiDsn) return {};
	return {
		transport: makeMultiplexedTransport(makeTransport, () => [
			sentryDsn,
			sazabiDsn,
		]),
	};
}
