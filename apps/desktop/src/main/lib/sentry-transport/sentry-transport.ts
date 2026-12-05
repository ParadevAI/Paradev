import {
	type BaseTransportOptions,
	dsnFromString,
	getEnvelopeEndpointWithUrlEncodedAuth,
	makeMultiplexedTransport,
	type Transport,
} from "@sentry/core";
import { isTelemetryEnabled } from "@superset/agent-setup/telemetry";
import { gateSentryTransport } from "@superset/shared/sentry-gate";

export function telemetryGatedTransport<
	Options,
	Envelope,
	Response,
	T extends {
		send(envelope: Envelope): PromiseLike<Response>;
		flush(timeout?: number): PromiseLike<boolean>;
	},
>(makeTransport: (options: Options) => T): (options: Options) => T {
	return gateSentryTransport(makeTransport, () => isTelemetryEnabled());
}

export function telemetryGatedOfflineTransport<
	Options,
	T extends {
		send(envelope: never): PromiseLike<unknown>;
		flush(timeout?: number): PromiseLike<boolean>;
	},
	Offline,
>(
	makeOfflineTransport: (makeBase: (options: Options) => T) => Offline,
	makeBaseTransport: (options: Options) => T,
): Offline {
	return makeOfflineTransport(telemetryGatedTransport(makeBaseTransport));
}

export function withSazabiCopy<
	Options extends BaseTransportOptions,
	T extends {
		send(envelope: never): PromiseLike<unknown>;
		flush(timeout?: number): PromiseLike<boolean>;
	},
>(
	makeTransport: (options: Options) => T,
	sentryDsn: string,
	sazabiDsn: string | undefined,
): (options: Options) => T {
	const sazabi = sazabiDsn ? dsnFromString(sazabiDsn) : undefined;
	if (!sazabiDsn || !sazabi) return makeTransport;

	// @sentry/electron pins an older @sentry/core: its envelope types differ, its transports do not.
	const makeCoreTransport = makeTransport as unknown as (
		options: Options,
	) => Transport;
	const multiplexed = makeMultiplexedTransport(
		(options: Options) => {
			const transport = makeCoreTransport(options);
			const isSazabi =
				options.url ===
				getEnvelopeEndpointWithUrlEncodedAuth(sazabi, options.tunnel);
			return isSazabi ? detached(transport) : transport;
		},
		() => [sentryDsn, sazabiDsn],
	);
	return multiplexed as unknown as (options: Options) => T;
}

// The multiplexer awaits every destination, so a Sazabi failure would make the
// offline queue store the envelope and send it to Sentry again.
function detached(transport: Transport): Transport {
	return {
		...transport,
		send: (envelope) => {
			transport.send(envelope).then(undefined, () => {});
			return Promise.resolve({});
		},
	};
}
