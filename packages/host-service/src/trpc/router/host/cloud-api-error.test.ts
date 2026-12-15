import { afterEach, describe, expect, test } from "bun:test";
import { TRPCClientError } from "@trpc/client";
import { TRPCError } from "@trpc/server";
import { createApiClient } from "../../../api";
import { fetchCloudApi } from "../../../api/fetchCloudApi";
import { JwtApiAuthProvider } from "../../../providers/auth/JwtAuthProvider";
import {
	rethrowCloudUnreachable,
	rethrowSessionRejected,
} from "./cloud-api-error";

function capture(error: unknown): TRPCError | null {
	try {
		rethrowCloudUnreachable(error);
		return null;
	} catch (thrown) {
		return thrown as TRPCError;
	}
}

function codedError(message: string, code: string): Error {
	return Object.assign(new Error(message), { code });
}

const originalFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = originalFetch;
});

function apiClient() {
	return createApiClient(
		"https://api.superset.test",
		{ getHeaders: async () => ({}), invalidateCache: () => {} } as never,
		"00000000-0000-0000-0000-000000000001",
	);
}

async function cloudCall(
	fetchImpl: (init?: RequestInit) => Promise<Response>,
): Promise<unknown> {
	globalThis.fetch = ((_: unknown, init?: RequestInit) =>
		fetchImpl(init)) as unknown as typeof fetch;
	return apiClient()
		.organization.getByIdFromJwt.query({
			id: "00000000-0000-0000-0000-000000000001",
		})
		.then(() => null)
		.catch((error: unknown) => error);
}

function rejectWith(cause: unknown) {
	return async () => {
		throw new TypeError("fetch failed", { cause });
	};
}

describe("rethrowCloudUnreachable", () => {
	test("a refused connect on every address (DESKTOP-21Y)", async () => {
		const refused = Object.assign(
			new AggregateError([
				codedError("connect EBADF 192.0.2.1:443", "EBADF"),
				codedError("connect EBADF 192.0.2.2:443", "EBADF"),
			]),
			{ code: "EBADF" },
		);
		const thrown = capture(await cloudCall(rejectWith(refused)));
		expect(thrown?.code).toBe("SERVICE_UNAVAILABLE");
		expect(thrown?.message).toContain("EBADF");
	});

	test("the other side closes the socket (HOST-SERVICE-DK)", async () => {
		const closed = codedError("other side closed", "UND_ERR_SOCKET");
		const thrown = capture(await cloudCall(rejectWith(closed)));
		expect(thrown?.code).toBe("SERVICE_UNAVAILABLE");
		expect(thrown?.message).toContain("other side closed");
	});

	test("a TLS alert with no code (HOST-SERVICE-F0)", async () => {
		const alert = new Error("SSL routines:TLSV1_ALERT_INTERNAL_ERROR");
		const thrown = capture(await cloudCall(rejectWith(alert)));
		expect(thrown?.code).toBe("SERVICE_UNAVAILABLE");
	});

	test("the request deadline fires (DESKTOP-1XK)", async () => {
		const deadline = AbortSignal.abort(
			new DOMException(
				"The operation was aborted due to timeout",
				"TimeoutError",
			),
		);
		const error = await fetchCloudApi("https://api.superset.test", {
			signal: deadline,
		}).catch((caught: unknown) => caught);
		const thrown = capture(TRPCClientError.from(error as Error));
		expect(thrown?.code).toBe("SERVICE_UNAVAILABLE");
		expect(thrown?.message).toContain("aborted due to timeout");
	});

	test("a transport error that did not come from a cloud fetch still reports", () => {
		const thrown = capture(
			TRPCClientError.from(
				new TypeError("fetch failed", {
					cause: codedError("read ECONNRESET", "ECONNRESET"),
				}),
			),
		);
		expect(thrown).toBeNull();
	});

	test("a request the caller cancelled still reports", async () => {
		const controller = new AbortController();
		controller.abort();
		const error = await fetchCloudApi("https://api.superset.test", {
			signal: controller.signal,
		}).catch((caught: unknown) => caught);
		expect((error as Error).name).toBe("AbortError");
		expect(capture(TRPCClientError.from(error as Error))).toBeNull();
	});

	test("an invalid API URL still reports", async () => {
		const error = await cloudCall(async () => {
			throw new TypeError("Failed to parse URL from /api/trpc", {
				cause: codedError("Invalid URL", "ERR_INVALID_URL"),
			});
		});
		expect(capture(error)).toBeNull();
	});

	test("an invalid header value still reports", async () => {
		const error = await cloudCall(async () => {
			throw new TypeError(
				'Headers.append: "Bearer a\nb" is an invalid header value.',
			);
		});
		expect(capture(error)).toBeNull();
	});

	test("an expired certificate still reports", async () => {
		const expired = codedError("certificate has expired", "CERT_HAS_EXPIRED");
		expect(capture(await cloudCall(rejectWith(expired)))).toBeNull();
	});

	test("an HTML body where JSON was expected still reports (HOST-SERVICE-EK)", async () => {
		const error = await cloudCall(
			async () =>
				new Response("<!DOCTYPE html><html></html>", {
					status: 403,
					headers: { "content-type": "text/html" },
				}),
		);
		expect(error).not.toBeNull();
		expect(capture(error)).toBeNull();
	});

	test("an application error from the cloud API still reports", async () => {
		const error = await cloudCall(
			async () =>
				new Response(
					JSON.stringify([
						{
							error: {
								json: {
									code: -32004,
									message: "Organization not found",
									data: { code: "NOT_FOUND", httpStatus: 404 },
								},
							},
						},
					]),
					{ status: 404, headers: { "content-type": "application/json" } },
				),
		);
		expect(error).toBeInstanceOf(TRPCClientError);
		expect(capture(error)).toBeNull();
	});

	test("our own typed error passes through untouched", () => {
		const thrown = capture(
			new TRPCError({
				code: "PRECONDITION_FAILED",
				message: "Organization not found or not accessible from JWT",
			}),
		);
		expect(thrown).toBeNull();
	});
});

describe("rethrowSessionRejected", () => {
	async function cloudCallWithMintStatus(status: number): Promise<unknown> {
		globalThis.fetch = (async () =>
			new Response("{}", { status })) as unknown as typeof fetch;
		const api = createApiClient(
			"https://api.superset.test",
			new JwtApiAuthProvider({
				getSessionToken: async () => "session-token",
				apiUrl: "https://api.superset.test",
			}),
			"00000000-0000-0000-0000-000000000001",
		);
		return api.organization.getByIdFromJwt
			.query({ id: "00000000-0000-0000-0000-000000000001" })
			.catch((error: unknown) => error);
	}

	function captureRejected(error: unknown): TRPCError | null {
		try {
			rethrowSessionRejected(error);
			return null;
		} catch (thrown) {
			return thrown as TRPCError;
		}
	}

	test("the cloud refuses to mint a JWT for the session (HOST-SERVICE-2R)", async () => {
		const thrown = captureRejected(await cloudCallWithMintStatus(401));
		expect(thrown?.code).toBe("UNAUTHORIZED");
	});

	test("a mint failure other than 401 still reports", async () => {
		expect(captureRejected(await cloudCallWithMintStatus(403))).toBeNull();
		expect(captureRejected(await cloudCallWithMintStatus(500))).toBeNull();
	});

	test("an UNAUTHORIZED answer from the cloud call itself still reports", () => {
		const thrown = captureRejected(
			TRPCClientError.from(
				new TRPCError({ code: "UNAUTHORIZED", message: "Unauthorized" }),
			),
		);
		expect(thrown).toBeNull();
	});
});
