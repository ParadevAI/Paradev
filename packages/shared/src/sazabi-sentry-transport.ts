import {
	type BaseTransportOptions,
	makeMultiplexedTransport,
	type Transport,
} from "@sentry/core";
import { isSazabiEnvelope } from "./sazabi-envelope";

export function sazabiSentryTransport<TO extends BaseTransportOptions>(
	makeTransport: (options: TO) => Transport,
	sentryDsn: string | undefined,
	sazabiDsn: string,
): (options: TO) => Transport {
	const sentryDsns = sentryDsn ? [sentryDsn] : [];
	return makeMultiplexedTransport(makeTransport, ({ envelope }) =>
		isSazabiEnvelope(envelope) ? [...sentryDsns, sazabiDsn] : sentryDsns,
	);
}
