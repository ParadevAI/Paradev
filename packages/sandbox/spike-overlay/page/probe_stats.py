"""Probe lines (img2/probe.mjs): per series fast share and p50s; clocks and HTTP for fast against slow creates."""
import json, statistics
from collections import OrderedDict
from pathlib import Path

D = Path(__file__).parent.parent / "data" / "img2"
FAST_MS = 1500


def rows():
    return [json.loads(l) for l in (D / "probe.jsonl").read_text().splitlines() if l.startswith("{")]


def med(v):
    v = [x for x in v if x is not None]
    return statistics.median(v) if v else None


def q(v, p):
    v = sorted(x for x in v if x is not None)
    return v[min(len(v) - 1, int(round(p * (len(v) - 1))))] if v else None


def create_ms(r):
    return r["api_started_ms"] and (r["create_returned_ms"])


def fast(r):
    d = r.get("disk_attach_minus_vm_started_ms")
    return d < 1000 if d is not None else r["create_returned_ms"] < FAST_MS


def series_table(rs):
    by = OrderedDict()
    for r in rs:
        by.setdefault(r["label"], []).append(r)
    out = []
    for label, s in by.items():
        ok = [r for r in s if not r["error"]]
        out.append({
            "label": label, "n": len(s), "errors": len(s) - len(ok), "fast": sum(fast(r) for r in ok),
            "create_p50": med([r["create_returned_ms"] for r in ok]), "create_p90": q([r["create_returned_ms"] for r in ok], .9),
            "first_byte_p50": med([r.get("first_byte_ms") for r in ok]), "started_p50": med([r.get("api_started_ms") for r in ok]),
            "post_attempts_max": max((len(r["create_attempts"]) for r in s), default=0),
            "non200": sum(1 for r in s for a in r["create_attempts"] if a["status"] != 200),
            "ratelimit_remaining_min": min((int(a["ratelimit"]["remaining"]) for r in s for a in r["create_attempts"] if a["ratelimit"]["remaining"]), default=None),
        })
    return out


def clocks(rs):
    out = {}
    for kind, sel in (("fast", fast), ("slow", lambda r: not fast(r))):
        s = [r for r in rs if not r["error"] and r.get("guest") and sel(r)]
        if not s:
            continue
        g = lambda k: [r.get(k) for r in s]
        out[kind] = {
            "n": len(s),
            "kernel_boot_minus_vm_started_s": [q(g("guest_boot_minus_vm_started_ms"), p) / 1000 for p in (0, .5, 1)],
            "pid1_minus_vm_started_ms": [q(g("pid1_minus_vm_started_ms"), p) for p in (0, .5, 1)],
            "disk_attach_minus_vm_started_ms": [q(g("disk_attach_minus_vm_started_ms"), p) for p in (0, .5, 1)],
            "create_returned_minus_vm_started_ms": [q([r["create_returned_ms"] - r["api_started_ms"] for r in s], p) for p in (0, .5, 1)],
            "guest_clock_minus_outside_ms": [q(g("guest_clock_minus_outside_ms"), p) for p in (0, .5, 1)],
            "unique_boot_ids": len({r["guest"]["boot_id"] for r in s}),
            "btime_minus_uptime_check_s": med([abs(r["btime_minus_vm_started_s"] - r["guest_boot_minus_vm_started_ms"] / 1000) for r in s]),
        }
    return out


def polls(rs):
    seen = {}
    for r in rs:
        if r["error"]:
            continue
        k = ("fast" if fast(r) else "slow") + " " + " → ".join(p["state"] for p in r["polls"])
        seen[k] = seen.get(k, 0) + 1
    return seen


def s1(ms):
    return "—" if ms is None else f"{ms / 1000:.2f}"


def html_series():
    h = "<div class=\"wrap\"><table><thead><tr><th>Series (env image unless named)</th><th>n</th><th>fast (root disk attached &lt; 1 s after <code>startedAt</code>)</th><th>create p50 / p90 s</th><th><code>startedAt</code> after send, p50 s</th><th>first byte p50 s</th><th>POST attempts per create (max)</th><th>non-200</th><th>x-ratelimit-remaining (min)</th></tr></thead><tbody>"
    for s in series_table(rows()):
        h += f"<tr><td>{s['label']}</td><td>{s['n']}</td><td>{s['fast']}/{s['n'] - s['errors']}</td><td>{s1(s['create_p50'])} / {s1(s['create_p90'])}</td><td>{s1(s['started_p50'])}</td><td>{s1(s['first_byte_p50'])}</td><td>{s['post_attempts_max']}</td><td>{s['non200']}</td><td>{s['ratelimit_remaining_min']}</td></tr>"
    return h + "</tbody></table></div>"


def html_clocks():
    c = clocks(rows())
    names = [("kernel_boot_minus_vm_started_s", "Guest kernel boot − API <code>startedAt</code> (s)", 1),
             ("disk_attach_minus_vm_started_ms", "Root disk hot-plugged (dmesg <code>vdb: detected capacity</code>) − <code>startedAt</code> (ms)", 0),
             ("pid1_minus_vm_started_ms", "PID 1 start − <code>startedAt</code> (ms)", 0),
             ("create_returned_minus_vm_started_ms", "Create returned − <code>startedAt</code> (ms)", 0),
             ("guest_clock_minus_outside_ms", "Guest wall clock − outside clock (ms)", 0)]
    h = "<div class=\"wrap\"><table><thead><tr><th>min / median / max</th>" + "".join(f"<th>{k} (n={v['n']}, {v['unique_boot_ids']} distinct boot_ids)</th>" for k, v in c.items()) + "</tr></thead><tbody>"
    for key, label, sec in names:
        h += f"<tr><td>{label}</td>" + "".join("<td>" + " / ".join(("—" if x is None else (f'{x:.1f}' if sec else f'{x:.0f}')) for x in v[key]) + "</td>" for v in c.values()) + "</tr>"
    return h + "</tbody></table></div>"


if __name__ == "__main__":
    rs = rows()
    for s in series_table(rs):
        print(s)
    print(json.dumps(clocks(rs), indent=1))
    for k, v in sorted(polls(rs).items(), key=lambda x: -x[1]):
        print(v, k)


def html_repro():
    def load(f):
        return [json.loads(l) for l in (D / f).read_text().splitlines() if l.startswith("{")]
    sets = [("managed <code>vercel/sandbox/ubuntu</code>", "managed"), ("custom 1 × 1.6 GB (1.7 GB)", "r1x1600"), ("custom 3 × 1.6 GB (5.1 GB)", "r3x1600"), ("custom 8 × 0.6 GB (5.1 GB)", "r8x600")]
    h = "<div class=\"wrap\"><table><thead><tr><th>Image</th><th>20 in a row: fast, first command p50 / p90 s</th><th>5 in parallel: fast, p50 s</th><th>slow creates: <code>startedAt</code> → create returned, p50 s</th></tr></thead><tbody>"
    for label, k in sets:
        s, p = load(f"repro-{k}-seq.jsonl"), load(f"repro-{k}-par.jsonl")
        fc = lambda rs: sum(r["first_command_ms"] < 1500 for r in rs)
        slow = [r["create_returned_ms"] - r["vm_started_ms"] for r in s + p if r["first_command_ms"] >= 1500]
        h += f"<tr><td>{label}</td><td>{fc(s)}/{len(s)}, {s1(med([r['first_command_ms'] for r in s]))} / {s1(q([r['first_command_ms'] for r in s], .9))}</td><td>{fc(p)}/{len(p)}, {s1(med([r['first_command_ms'] for r in p]))}</td><td>{s1(med(slow)) if slow else '— (none slow)'}</td></tr>"
    return h + "</tbody></table></div>"
