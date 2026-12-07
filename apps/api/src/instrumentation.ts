import * as Sentry from "@sentry/nextjs";
import type { Instrumentation } from "next";
import { logRouteError } from "@/lib/server-error-log";

export async function register() {
	if (process.env.NEXT_RUNTIME === "nodejs") {
		await import("../sentry.server.config");
	}

	if (process.env.NEXT_RUNTIME === "edge") {
		await import("../sentry.edge.config");
	}
}

export const onRequestError: Instrumentation.onRequestError = (
	error,
	request,
	context,
) => {
	logRouteError({
		routePath: context.routePath,
		error,
		headers: request.headers,
	});
	return Sentry.captureRequestError(error, request, context);
};
