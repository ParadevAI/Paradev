import {
	dsnFromString,
	getEnvelopeEndpointWithUrlEncodedAuth,
	makeMultiplexedTransport,
} from "@sentry/core";
import type { makeElectronTransport } from "@sentry/electron/main";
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

export type ElectronTransport = ReturnType<typeof makeElectronTransport>;
export type ElectronTransportOptions = Parameters<
	typeof makeElectronTransport
>[0];

// @sentry/electron 7.20.2 types its transports with its own @sentry/core 10.75.0, not ours (10.75.2).
const multiplexElectronTransports = makeMultiplexedTransport as unknown as (
	makeTransport: (options: ElectronTransportOptions) => ElectronTransport,
	matcher: () => string[],
) => (options: ElectronTransportOptions) => ElectronTransport;

export function withSazabiCopy(
	makeTransport: (options: ElectronTransportOptions) => ElectronTransport,
	sentryDsn: string,
	sazabiDsn: string,
): (options: ElectronTransportOptions) => ElectronTransport {
	const sazabi = dsnFromString(sazabiDsn);

	return multiplexElectronTransports(
		(options) => {
			const transport = makeTransport(options);
			const isSazabi =
				sazabi !== undefined &&
				options.url ===
					getEnvelopeEndpointWithUrlEncodedAuth(sazabi, options.tunnel);
			return isSazabi ? detached(transport) : transport;
		},
		() => [sentryDsn, sazabiDsn],
	);
}

// The multiplexer awaits every destination, so a Sazabi failure would make the
// offline queue store the envelope and send it to Sentry again.
function detached(transport: ElectronTransport): ElectronTransport {
	return {
		...transport,
		send: (envelope) => {
			transport.send(envelope).then(undefined, () => {});
			return Promise.resolve({});
		},
	};
}
