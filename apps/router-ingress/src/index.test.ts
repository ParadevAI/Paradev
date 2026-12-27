/// <reference types="bun" />
import { afterEach, expect, mock, spyOn, test } from "bun:test";
import ingress from "./index";

const endpoint = "https://router.superset.sh/codex/responses";
const limit = 20 * 1024 * 1024;

afterEach(() => {
	mock.restore();
});

function serve(response = new Response("container")) {
	const origin = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response("origin"),
	);
	const container = mock(async () => response);
	const send = (request: Request) =>
		ingress.fetch(request, { CODEX_ROUTER: { fetch: container } });
	return { origin, container, send };
}

test("a request within the function limit goes straight to the origin", async () => {
	const { origin, container, send } = serve();
	const request = new Request(endpoint, {
		method: "POST",
		headers: { "content-length": String(limit - 1) },
	});
	await send(request);
	expect(origin).toHaveBeenCalledWith(request, {
		redirect: "manual",
		signal: request.signal,
	});
	expect(container).not.toHaveBeenCalled();
});

test.each([
	"",
	"/compact",
])("forwards the original request and response streams for /responses%s at the limit", async (path) => {
	const request = new Request(`${endpoint}${path}?trace=1`, {
		method: "POST",
		headers: {
			authorization: "Bearer example",
			"x-superset-organization-id": "org",
			"x-pdev-account": "account",
			"content-length": String(limit),
		},
		body: new ReadableStream(),
	});
	const response = new Response(new ReadableStream(), {
		headers: { "content-type": "text/event-stream" },
	});
	const { origin, container, send } = serve(response);
	expect(await send(request)).toBe(response);
	expect(container).toHaveBeenCalledTimes(1);
	expect(container).toHaveBeenCalledWith(request, {
		redirect: "manual",
		signal: request.signal,
	});
	expect(origin).not.toHaveBeenCalled();
	expect(request.bodyUsed).toBe(false);
	expect(response.bodyUsed).toBe(false);
});

test("an upload with no declared length cannot be assumed to fit", async () => {
	const { container, send } = serve();
	const request = new Request(endpoint, {
		method: "POST",
		body: new ReadableStream(),
	});
	await send(request);
	expect(container).toHaveBeenCalledTimes(1);
	expect(request.bodyUsed).toBe(false);
});

test("does not retry a rejected turn against another origin", async () => {
	const response = new Response("rejected", { status: 413 });
	const { origin, container, send } = serve(response);
	const request = new Request(endpoint, {
		method: "POST",
		headers: { "content-length": String(limit + 1) },
	});
	expect(await send(request)).toBe(response);
	expect(container).toHaveBeenCalledTimes(1);
	expect(origin).not.toHaveBeenCalled();
});

test.each([
	["GET", ""],
	["POST", "/other"],
	["POST", "-other"],
])("%s /responses%s still reaches the origin", async (method, suffix) => {
	const { origin, container, send } = serve();
	const request = new Request(endpoint + suffix, { method });
	await send(request);
	expect(origin).toHaveBeenCalledTimes(1);
	expect(container).not.toHaveBeenCalled();
});
