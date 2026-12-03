"""Create phases from phases.ts lines: p50 / p90 / max per phase."""
import json, statistics, sys
from pathlib import Path

D = Path(__file__).parent.parent / "data" / "img2"
KEYS = ["api_accept_ms", "queue_to_vm_ms", "vm_to_return_ms", "create_ms", "first_cmd_ms", "total_ms"]


def load(name):
    return [r for r in (json.loads(l) for l in (D / name).read_text().splitlines() if l.strip()) if "error" not in r]


def q(x, p):
    x = sorted(x); return x[min(len(x) - 1, int(round(p * (len(x) - 1))))]


def fmt(v):
    return f"{statistics.median(v)/1000:.2f} / {q(v,.9)/1000:.2f} / {max(v)/1000:.2f}" if v else "—"


def table(sets, html=False):
    rows = [(label, load(f)) for label, f in sets if (D / f).exists()]
    if html:
        h = "<div class=\"wrap\"><table><thead><tr><th>Source</th><th>n</th>" + "".join(f"<th>{k.replace('_ms','')}</th>" for k in KEYS) + "</tr></thead><tbody>"
        b = "".join(f"<tr><td>{l}</td><td>{len(r)}</td>" + "".join(f"<td>{fmt([x[k] for x in r if x.get(k) is not None])}</td>" for k in KEYS) + "</tr>" for l, r in rows)
        return h + b + "</tbody></table></div>"
    return "\n".join(f"{l:28} n={len(r):2} " + " ".join(f"{k[:-3]}={fmt([x[k] for x in r if x.get(k) is not None])}" for k in KEYS) for l, r in rows)


if __name__ == "__main__":
    print(table([tuple(a.split("=", 1)) for a in sys.argv[1:]]))
