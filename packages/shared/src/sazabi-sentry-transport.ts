import {
	type BaseTransportOptions,
	makeMultiplexedTransport,
	type Transport,
} from "@sentry/core";

export function sazabiSentryTransport<TO extends BaseTransportOptions>(
	makeTransport: (options: TO) => Transport,
	sentryDsn: string | undefined,
	sazabiDsn: string,
): (options: TO) => Transport {
	const dsns = sentryDsn ? [sentryDsn, sazabiDsn] : [sazabiDsn];
	return makeMultiplexedTransport(makeTransport, () => dsns);
}
