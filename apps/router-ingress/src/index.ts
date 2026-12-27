interface Env {
	CODEX_ROUTER: Pick<Fetcher, "fetch">;
}

// Vercel rejects bodies over 20 MiB before the router can read them.
// Codex includes the whole conversation, even when asking to compact it.
const FUNCTION_LIMIT = 20 * 1024 * 1024;

function needsContainer(request: Request) {
	if (request.method !== "POST") return false;
	const { pathname } = new URL(request.url);
	if (
		pathname !== "/codex/responses" &&
		pathname !== "/codex/responses/compact"
	) {
		return false;
	}

	const size = request.headers.get("content-length");
	return size === null || !/^\d+$/.test(size) || Number(size) >= FUNCTION_LIMIT;
}

export default {
	fetch(request: Request, env: Env) {
		const init: RequestInit = { redirect: "manual", signal: request.signal };
		return needsContainer(request)
			? env.CODEX_ROUTER.fetch(request, init)
			: fetch(request, init);
	},
} satisfies ExportedHandler<Env>;
