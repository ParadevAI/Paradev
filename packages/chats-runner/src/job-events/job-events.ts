import type {
	ExecEvent,
	JobNotifier,
	ProcessExited,
	ProcessMatched,
} from "@superset/exec-server";

const POST_ATTEMPTS = 5;
const POST_FIRST_DELAY_MS = 500;

export interface JobEventsOptions {
	sleep?: (ms: number) => Promise<void>;
	attempts?: number;
}

/**
 * `POST <api>/jobs/<processId>/events` with `{ event, params }`, the exec/v1 event. Retried with backoff on network
 * errors and 5xx; a 4xx is not retried. The box's network policy adds the box's credential to the request.
 */
export function postJobEventOverHttp(
	apiUrl: string,
	opts: JobEventsOptions = {},
) {
	const base = apiUrl.replace(/\/+$/, "");
	const sleep =
		opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	const attempts = opts.attempts ?? POST_ATTEMPTS;
	return async (
		event: ExecEvent,
		params: ProcessExited | ProcessMatched,
	): Promise<void> => {
		const url = `${base}/jobs/${encodeURIComponent(params.processId)}/events`;
		for (let attempt = 1; ; attempt++) {
			const status = await fetch(url, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ event, params }),
			}).then(
				(res) => res.status,
				() => 0,
			);
			if (status > 0 && status < 500) {
				if (status >= 400)
					console.error(
						`dev-runner: the API refused ${event} for job ${params.processId} (${status})`,
					);
				return;
			}
			if (attempt >= attempts) {
				console.error(
					`dev-runner: couldn't report ${event} for job ${params.processId} (${status || "unreachable"})`,
				);
				return;
			}
			await sleep(POST_FIRST_DELAY_MS * 2 ** (attempt - 1));
		}
	};
}

export function jobEventsOverHttp(
	apiUrl: string,
	opts: JobEventsOptions = {},
): JobNotifier {
	const post = postJobEventOverHttp(apiUrl, opts);
	return {
		exited: (event) => void post("process/exited", event),
		matched: (event) => void post("process/matched", event),
	};
}
