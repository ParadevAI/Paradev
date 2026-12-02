"""Wake phases per layout, from the wake2 driver's JSON lines."""
import json, re, statistics, sys
from pathlib import Path

D = Path(__file__).parent.parent / "data" / "wake"


def wakes(path):
    out = []
    for line in (D / path).read_text().splitlines():
        m = re.match(r"^WAKE \d+ (\{.*\})", line)
        if m:
            out.append(json.loads(m.group(1)))
    return out


def phases(w):
    put = w.get("diag.put_ms", 0)
    get = w.get("get", 0)
    r = {
        "apply claim (resume)": (w["apply_claim"] - get) / 1000,
        "start boot": (w["start_boot"] - w["apply_claim"] - put) / 1000,
        "box: boot.start → host.ready": w["box_phases"].get("host.ready", 0) / 1000,
        "box: overlay entry": (w["box_phases"].get("overlay.inside", 0) - w["box_phases"].get("overlay.enter", 0)) / 1000 if "overlay.enter" in w["box_phases"] else None,
        "settle (host answers + env push)": (w["settle"] - w["start_boot"]) / 1000,
        "wake → host answers": (w["host_answers"] - get - put) / 1000,
        "wake → first terminal output": (w["first_terminal"] - get - put) / 1000,
    }
    if "heavy" in w:
        r["first git status"] = w["heavy"]["git_status"] / 1000
        r["first typecheck (turbo, cached)"] = w["heavy"]["typecheck"] / 1000
    return r


def q(x, p):
    x = sorted(x)
    return x[min(len(x) - 1, int(round(p * (len(x) - 1))))]


def table(sets):
    keys = list(phases(wakes(sets[0][1])[0]).keys())
    rows = {}
    for label, path in sets:
        ps = [phases(w) for w in wakes(path)]
        for k in keys:
            v = [p[k] for p in ps if p.get(k) is not None]
            rows.setdefault(k, []).append((label, len(v), statistics.median(v) if v else None, q(v, .9) if v else None, max(v) if v else None))
    return keys, rows


if __name__ == "__main__":
    sets = [("A today", "wake-A.txt"), ("C index=on", "wake-C.txt"), ("C index=off", "wake-C-noindex.txt"),
            ("C iad1 index=on", "wake-iad.txt"), ("C iad1 index=off", "wake-iad-noindex.txt")]
    keys, rows = table(sets)
    for k in keys:
        print(k)
        for label, n, p50, p90, mx in rows[k]:
            if p50 is not None:
                print(f"   {label:18} n={n:2}  p50 {p50:6.2f}  p90 {p90:6.2f}  max {mx:6.2f}")


def html_table(sets=None):
    sets = sets or [("A today", "wake-A.txt"), ("C index=on", "wake-C.txt"), ("C index=off", "wake-C-noindex.txt"),
            ("C iad1 index=on", "wake-iad.txt"), ("C iad1 index=off", "wake-iad-noindex.txt")]
    keys, rows = table(sets)
    head = "<tr><th>Phase</th>" + "".join(f"<th>{l}<br><small>n={len(wakes(p))}</small></th>" for l, p in sets) + "</tr>"
    body = []
    for k in keys:
        cells = "".join("<td>—</td>" if p50 is None else f"<td>{p50:.2f} / {p90:.2f} / {mx:.2f}</td>" for _, _, p50, p90, mx in rows[k])
        body.append(f"<tr><td>{k}</td>{cells}</tr>")
    return f'<div class="wrap"><table><thead>{head}</thead><tbody>{"".join(body)}</tbody></table></div>'
