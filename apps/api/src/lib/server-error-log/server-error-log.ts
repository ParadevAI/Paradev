import * as Sentry from "@sentry/nextjs";
import { rawErrorMessage } from "@superset/i18n/errors";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { DrizzleQueryError } from "drizzle-orm";

const MAX_MESSAGE_LENGTH = 500;

export interface ServerErrorLine {
	event: "api.request_failed";
	route: string;
	status: number;
	code: string | null;
	errorName: string;
	errorMessage: string;
	requestId: string | null;
}

// A DrizzleQueryError message lists every bind parameter, so its driver error is logged instead.
function rootError(error: unknown): unknown {
	const source =
		error instanceof TRPCError && error.cause ? error.cause : error;
	return source instanceof DrizzleQueryError && source.cause
		? source.cause
		: source;
}

export function serverErrorLine({
	route,
	status,
	code,
	error,
	requestId,
}: {
	route: string;
	status: number;
	code: string | null;
	error: unknown;
	requestId: string | null;
}): ServerErrorLine {
	const root = rootError(error);
	return {
		event: "api.request_failed",
		route,
		status,
		code,
		errorName: root instanceof Error ? root.name : typeof root,
		errorMessage: rawErrorMessage(root).slice(0, MAX_MESSAGE_LENGTH),
		requestId,
	};
}

export function requestIdFrom(
	headers: Headers | Record<string, string | string[] | undefined>,
): string | null {
	const value =
		headers instanceof Headers
			? headers.get("x-vercel-id")
			: headers["x-vercel-id"];
	return (Array.isArray(value) ? value[0] : value) ?? null;
}

export function logTrpcError({
	path,
	error,
	req,
	log = console.error,
	report = Sentry.captureException,
}: {
	path: string | undefined;
	error: TRPCError;
	req: Request;
	log?: (line: string) => void;
	report?: (error: unknown, hint: { tags: Record<string, string> }) => void;
}): void {
	const status = getHTTPStatusCodeFromError(error);
	if (status < 500) return;
	const route = `trpc:${path ?? "<no-path>"}`;
	log(
		JSON.stringify(
			serverErrorLine({
				route,
				status,
				code: error.code,
				error,
				requestId: requestIdFrom(req.headers),
			}),
		),
	);
	report(error.cause ?? error, { tags: { route, code: error.code } });
}

export function logRouteError({
	routePath,
	error,
	headers,
	log = console.error,
}: {
	routePath: string;
	error: unknown;
	headers: Record<string, string | string[] | undefined>;
	log?: (line: string) => void;
}): void {
	log(
		JSON.stringify(
			serverErrorLine({
				route: routePath,
				status: 500,
				code: null,
				error,
				requestId: requestIdFrom(headers),
			}),
		),
	);
}
