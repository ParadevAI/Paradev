import {
	type Client,
	createEnvelope,
	dsnFromString,
	getEnvelopeEndpointWithUrlEncodedAuth,
	type Transport,
} from "@sentry/core";
import { makeFetchTransport } from "@sentry/react";

type CreateTransport = (options: {
	url: string;
	recordDroppedEvent: () => void;
}) => Transport;

export function forwardToSazabi(
	client: Pick<Client, "on">,
	dsn: string | undefined,
	createTransport: CreateTransport = makeFetchTransport,
): void {
	const parsedDsn = dsn ? dsnFromString(dsn) : undefined;
	if (!dsn || !parsedDsn) return;
	const transport = createTransport({
		url: getEnvelopeEndpointWithUrlEncodedAuth(parsedDsn),
		recordDroppedEvent: () => {},
	});
	client.on("beforeEnvelope", (envelope) => {
		transport
			.send(createEnvelope({ ...envelope[0], dsn }, envelope[1]))
			.then(undefined, () => {});
	});
}
