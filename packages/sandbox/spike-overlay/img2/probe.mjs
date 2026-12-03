// probe.mjs <raw|sdk> <label> <image> [options-json]: one create from an image, recorded for a Vercel engineer.
// - every HTTP attempt of the create (status, duration, all response headers), so retries and throttling show;
// - the sandbox's status polled every 100 ms by name while the create runs;
// - the first command over the raw stream: request sent, response headers, command started, first stdout byte;
// - the guest's clocks: uptime, btime, wall clock, PID 1 start, boot_id, dmesg tail.
// Needs VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_PROJECT_ID. Prints one JSON line, then deletes the sandbox.
const [mode, label, image, extra = "{}"] = process.argv.slice(2);
const opts = JSON.parse(extra);
const token = process.env.VERCEL_TOKEN, teamId = process.env.VERCEL_TEAM_ID, projectId = process.env.VERCEL_PROJECT_ID;
const API = "https://api.vercel.com", H = { authorization: `Bearer ${token}`, "content-type": "application/json" };
const name = `${process.env.NAME_PREFIX ?? "probe"}-${Date.now().toString(36)}`;
const t0 = Date.now(), rel = () => Date.now() - t0;
const attempts = [], polls = [];

let creating = true;
const poller = (async () => {
	let last = "";
	while (creating) {
		const at = rel();
		const r = await fetch(`${API}/v2/sandboxes/${name}?teamId=${teamId}&projectId=${projectId}&resume=false`, { headers: H }).catch((e) => ({ status: 0, json: async () => ({ e: String(e) }) }));
		const j = await r.json().catch(() => ({}));
		const state = `${r.status}/${j.sandbox?.status ?? "-"}/${j.session?.status ?? "-"}`;
		if (state !== last) polls.push({ at, state, session: j.session?.id ?? null, requestedAt: j.session?.requestedAt ?? null, startedAt: j.session?.startedAt ?? null });
		last = state;
		await new Promise((res) => setTimeout(res, 100));
	}
})();

const body = { projectId, name, image, region: "sfo1", persistent: false, timeout: 5 * 60_000, resources: { vcpus: 8 }, ports: [], ...opts };
async function logged(url, init) {
	const a = { method: init?.method ?? "GET", path: new URL(url).pathname, sent: rel() };
	const r = await fetch(url, init);
	Object.assign(a, { status: r.status, headers_ms: rel() - a.sent, headers: Object.fromEntries(r.headers) });
	attempts.push(a);
	return r;
}
let created, error = null;
try {
	if (mode === "raw") {
		const r = await logged(`${API}/v3/sandboxes?teamId=${teamId}`, { method: "POST", headers: H, body: JSON.stringify(body) });
		const j = await r.json();
		if (r.status !== 200) throw new Error(`HTTP ${r.status} ${JSON.stringify(j).slice(0, 300)}`);
		created = j;
	} else {
		const { Sandbox } = await import("@vercel/sandbox");
		const { projectId: _, ...rest } = body;
		const box = await Sandbox.create({ token, teamId, projectId, ...rest, fetch: logged });
		created = { sandbox: { name: box.name }, session: { id: box.currentSession().sessionId, requestedAt: box.currentSession().requestedAt.getTime(), startedAt: box.currentSession().startedAt?.getTime() } };
	}
} catch (e) { error = String(e?.message ?? e).slice(0, 300); }
const createReturned = rel();
creating = false;
await poller;

const row = { mode, label, sent: new Date(t0).toISOString(), image, sandbox: name, opts, create_returned_ms: createReturned, error, polls,
	create_attempts: attempts.filter((a) => a.method === "POST").map(({ headers, ...a }) => ({ ...a, ratelimit: { limit: headers["x-ratelimit-limit"], remaining: headers["x-ratelimit-remaining"], reset: headers["x-ratelimit-reset"] }, retry_after: headers["retry-after"] ?? null, vercel_id: headers["x-vercel-id"], headers })) };
if (created) {
	const sid = created.session.id;
	Object.assign(row, { session: sid, api_requested_ms: created.session.requestedAt - t0, api_started_ms: created.session.startedAt - t0 });
	const script = [
		"echo UP $(cut -d' ' -f1 /proc/uptime)", "echo NOWNS $(date +%s%N)", "echo BTIME $(awk '/btime/{print $2}' /proc/stat)",
		"echo PID1TICKS $(awk '{print $22}' /proc/1/stat)", "echo HZ $(getconf CLK_TCK)", "echo BOOTID $(cat /proc/sys/kernel/random/boot_id)",
		"echo CLOCKSRC $(cat /sys/devices/system/clocksource/clocksource0/current_clocksource 2>/dev/null)",
		"echo SA $(systemd-analyze 2>&1 | head -1)", "dmesg 2>/dev/null | wc -l | sed 's/^/DMESGN /'", "dmesg 2>/dev/null | grep -E ' vd[a-z]|XFS|EXT4|virtio' | tail -8 | sed 's/^/DMESG /'",
	].join("; ");
	const cs = rel();
	const c = await fetch(`${API}/v2/sandboxes/sessions/${sid}/cmd?teamId=${teamId}`, { method: "POST", headers: H, body: JSON.stringify({ command: "bash", args: ["-c", script], sudo: true, wait: true, logs: true }) });
	const ch = rel();
	const reader = c.body.getReader(); const dec = new TextDecoder();
	let buf = "", out = "", started = null, firstByte = null;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buf += dec.decode(value, { stream: true });
		let i;
		while ((i = buf.indexOf("\n")) >= 0) {
			const line = buf.slice(0, i); buf = buf.slice(i + 1);
			if (!line) continue;
			const j = JSON.parse(line);
			if (j.command && started === null) started = rel();
			if (j.data !== undefined) { if (firstByte === null) firstByte = rel(); out += j.data; }
		}
	}
	const outside = (cs + (firstByte ?? rel())) / 2 + t0;
	const kv = {}; const dmesg = [];
	for (const l of out.trim().split("\n")) { const [k, ...v] = l.split(" "); if (k === "DMESG") dmesg.push(v.join(" ")); else kv[k] = v.join(" "); }
	const up = Number(kv.UP) * 1000, nowMs = Number(kv.NOWNS) / 1e6, guestBoot = nowMs - up;
	Object.assign(row, {
		cmd_sent_ms: cs, cmd_headers_ms: ch, cmd_status: c.status, cmd_started_ms: started, first_byte_ms: firstByte,
		guest: { uptime_s: up / 1000, boot_id: kv.BOOTID, btime: Number(kv.BTIME), pid1_start_s: Number(kv.PID1TICKS) / Number(kv.HZ), clocksource: kv.CLOCKSRC, systemd_analyze: kv.SA, dmesg_lines: Number(kv.DMESGN), dmesg_tail: dmesg },
		guest_clock_minus_outside_ms: Math.round(nowMs - outside), clock_uncertainty_ms: Math.round(((firstByte ?? rel()) - cs) / 2),
		guest_boot_minus_vm_started_ms: Math.round(guestBoot - created.session.startedAt),
		btime_minus_vm_started_s: Number(kv.BTIME) - created.session.startedAt / 1000,
		pid1_minus_vm_started_ms: Math.round(guestBoot + (Number(kv.PID1TICKS) / Number(kv.HZ)) * 1000 - created.session.startedAt),
		disk_attach_minus_vm_started_ms: (() => { const m = dmesg.map((l) => l.match(/^\[\s*([\d.]+)\] (vd[a-z]): detected capacity/)).filter(Boolean).pop(); return m ? Math.round(guestBoot + Number(m[1]) * 1000 - created.session.startedAt) : null; })(),
	});
	await fetch(`${API}/v2/sandboxes/${name}?teamId=${teamId}&projectId=${projectId}`, { method: "DELETE", headers: H }).catch(() => {});
}
console.log(JSON.stringify(row));
