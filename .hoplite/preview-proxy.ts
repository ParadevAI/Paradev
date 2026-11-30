// Single-origin front for the managed Preview. The browser can only reach the
// preview port, so /api goes to the API and everything else to the web app.
// The preview gateway forwards Host and Referer as localhost, so the server
// never sees the public origin: the API and web origins inlined into client JS are
// swapped for the browser's own location.origin, and redirects become relative.
const LISTEN_PORT = Number(process.env.PREVIEW_PORT ?? 3000);
const API_PORT = process.env.API_PORT ?? 3001;
const WEB = `http://127.0.0.1:${process.env.PREVIEW_WEB_PORT ?? 3020}`;
const API = `http://127.0.0.1:${API_PORT}`;
const LOCAL_ORIGINS = [`http://localhost:${LISTEN_PORT}`, `http://localhost:${API_PORT}`];
const ORIGIN_LITERALS = LOCAL_ORIGINS.flatMap((origin) => [`"${origin}"`, `'${origin}'`]);
const RUNTIME_ORIGIN = (literal: string) =>
	`(typeof location!=="undefined"?location.origin:${literal})`;

function upstreamFor(pathname: string): string {
	return pathname === "/api" || pathname.startsWith("/api/") ? API : WEB;
}

function relativeLocation(value: string): string {
	for (const origin of LOCAL_ORIGINS) {
		if (value.startsWith(origin)) return value.slice(origin.length) || "/";
	}
	return value;
}

type WsData = { target: string; protocols: string | null; upstream?: WebSocket; queue: (string | Buffer)[] };

Bun.serve<WsData, never>({
	port: LISTEN_PORT,
	hostname: "0.0.0.0",
	idleTimeout: 255,
	async fetch(req, server) {
		const url = new URL(req.url);
		const upstream = upstreamFor(url.pathname);

		if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
			const target = `${upstream.replace(/^http/, "ws")}${url.pathname}${url.search}`;
			const protocols = req.headers.get("sec-websocket-protocol");
			if (server.upgrade(req, { data: { target, protocols, queue: [] } })) return;
			return new Response("websocket upgrade failed", { status: 400 });
		}

		const headers = new Headers(req.headers);
		// Rewritten bodies differ from upstream, so upstream validators must not produce 304s.
		for (const name of ["accept-encoding", "if-none-match", "if-modified-since"]) headers.delete(name);
		headers.set("host", new URL(upstream).host);

		const res = await fetch(`${upstream}${url.pathname}${url.search}`, {
			method: req.method,
			headers,
			body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer(),
			redirect: "manual",
		});

		const out = new Headers();
		res.headers.forEach((value, name) => {
			if (["set-cookie", "content-length", "content-encoding"].includes(name)) return;
			out.set(name, name === "location" ? relativeLocation(value) : value);
		});
		for (const cookie of res.headers.getSetCookie()) {
			out.append("set-cookie", cookie.replace(/;\s*Domain=[^;]*/i, ""));
		}

		if (!/javascript/.test(res.headers.get("content-type") ?? "") || !res.body) {
			return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
		}
		let body = await res.text();
		for (const literal of ORIGIN_LITERALS) body = body.replaceAll(literal, RUNTIME_ORIGIN(literal));
		out.delete("etag");
		out.delete("last-modified");
		out.set("cache-control", "no-store");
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
