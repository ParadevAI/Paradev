// Single-origin front for the managed Preview: the browser only reaches the
// preview port, so /api goes to the API and the rest to the web app, and the
// localhost origins baked into pages and headers are rewritten to the public one.
const LISTEN_PORT = Number(process.env.PREVIEW_PORT ?? 3000);
const WEB = `http://127.0.0.1:${process.env.PREVIEW_WEB_PORT ?? 3020}`;
const API = `http://127.0.0.1:${process.env.API_PORT ?? 3001}`;
const LOCAL_WEB_ORIGIN = `http://localhost:${LISTEN_PORT}`;
const LOCAL_API_ORIGIN = `http://localhost:${process.env.API_PORT ?? 3001}`;

const TEXT_TYPES = /html|javascript|json|css|text\/|x-component/;

function upstreamFor(pathname: string): string {
	return pathname === "/api" || pathname.startsWith("/api/") ? API : WEB;
}

// The preview gateway may forward with a localhost Host header, so trust the
// browser's own Origin/Referer first.
function publicOrigin(req: Request): string {
	for (const name of ["origin", "referer"]) {
		const value = req.headers.get(name);
		if (!value || value === "null") continue;
		try {
			return new URL(value).origin;
		} catch {}
	}
	const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
	const proto =
		req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "");
	return host ? `${proto}://${host}` : LOCAL_WEB_ORIGIN;
}

function toPublic(text: string, origin: string): string {
	return text.replaceAll(LOCAL_API_ORIGIN, origin).replaceAll(LOCAL_WEB_ORIGIN, origin);
}

function toLocal(value: string, origin: string): string {
	return value.replaceAll(origin, LOCAL_WEB_ORIGIN);
}

type WsData = { target: string; protocols: string | null; upstream?: WebSocket; queue: (string | Buffer)[] };

Bun.serve<WsData, never>({
	port: LISTEN_PORT,
	hostname: "0.0.0.0",
	idleTimeout: 255,
	async fetch(req, server) {
		const url = new URL(req.url);
		if (url.pathname === "/__preview-headers") {
			return Response.json(Object.fromEntries(req.headers));
		}
		const origin = publicOrigin(req);
		const upstream = upstreamFor(url.pathname);

		if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
			const target = `${upstream.replace(/^http/, "ws")}${url.pathname}${url.search}`;
			const protocols = req.headers.get("sec-websocket-protocol");
			if (server.upgrade(req, { data: { target, protocols, queue: [] } })) return;
			return new Response("websocket upgrade failed", { status: 400 });
		}

		const headers = new Headers(req.headers);
		// Bodies are rewritten per origin, so upstream validators must not produce 304s.
		for (const name of ["accept-encoding", "if-none-match", "if-modified-since"]) headers.delete(name);
		headers.set("host", new URL(upstream).host);
		for (const name of ["origin", "referer"]) {
			const value = headers.get(name);
			if (value) headers.set(name, toLocal(value, origin));
		}

		const res = await fetch(`${upstream}${url.pathname}${url.search}`, {
			method: req.method,
			headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(),
			redirect: "manual",
		});

		const out = new Headers();
		res.headers.forEach((value, name) => {
			if (name === "set-cookie" || name === "content-length" || name === "content-encoding") return;
			out.set(name, toPublic(value, origin));
		});
		for (const cookie of res.headers.getSetCookie()) {
			out.append("set-cookie", cookie.replace(/;\s*Domain=[^;]*/i, ""));
		}

		const type = res.headers.get("content-type") ?? "";
		const rewrite = TEXT_TYPES.test(type) && res.body;
		if (rewrite) {
			out.delete("etag");
			out.delete("last-modified");
			out.set("cache-control", "no-store");
		}
		const body = rewrite ? toPublic(await res.text(), origin) : res.body;
		return new Response(body, { status: res.status, statusText: res.statusText, headers: out });
	},
	websocket: {
		open(ws) {
			const protocols = ws.data.protocols?.split(",").map((p) => p.trim());
			const upstream = new WebSocket(ws.data.target, protocols);
			upstream.binaryType = "nodebuffer";
			ws.data.upstream = upstream;
			upstream.onopen = () => {
				for (const message of ws.data.queue) upstream.send(message);
				ws.data.queue = [];
			};
			upstream.onmessage = (event) => ws.send(event.data as string | Buffer);
			upstream.onclose = () => ws.close();
			upstream.onerror = () => ws.close();
		},
		message(ws, message) {
			const upstream = ws.data.upstream;
			if (upstream?.readyState === WebSocket.OPEN) upstream.send(message);
			else ws.data.queue.push(message);
		},
		close(ws) {
			ws.data.upstream?.close();
		},
	},
});

console.log(`[preview-proxy] :${LISTEN_PORT} -> web ${WEB}, /api -> ${API}`);
