import { BODY_BUDGET_BYTES, bytesToDrop } from "./budget";
import { dropOldestImages } from "./dropOldestImages";

interface RouterIngressEnv {
	ROUTER_ORIGIN: string;
}

export default {
	async fetch(request: Request, env: RouterIngressEnv): Promise<Response> {
		const url = new URL(request.url);
		const origin = new URL(`${url.pathname}${url.search}`, env.ROUTER_ORIGIN);
		const length = Number(request.headers.get("content-length"));
		if (!request.body || !(length > BODY_BUDGET_BYTES)) {
			return fetch(new Request(origin.toString(), request));
		}

		const headers = new Headers(request.headers);
		headers.delete("content-length");
		const body = request.body.pipeThrough(
			dropOldestImages(bytesToDrop(length), (dropped) => {
				console.log({
					message: "dropped oldest images from an oversized request",
					path: url.pathname,
					requestBytes: length,
					sentBytes: length - dropped.bytes,
					droppedImages: dropped.images,
				});
			}),
		);
		return fetch(
			new Request(origin.toString(), {
				method: request.method,
				headers,
				body,
				redirect: "manual",
			}),
		);
	},
};
