"""Create phases from the wake2 driver's create lines: provider create, apply claim, box boot, host answers."""
import json, re, statistics, sys
from pathlib import Path

D = Path(__file__).parent.parent / "data" / "img"


def rows(path):
    out = []
    for line in (D / path).read_text().splitlines():
        m = re.match(r"^WAKE \d+ (\{.*\})", line)
        if m:
            out.append(json.loads(m.group(1)))
    return out


def phases(w):
    c = w.get("provider.create", w.get("get", 0))
    return {
        "provider create / resume": c / 1000,
        "apply claim": (w["apply_claim"] - c) / 1000,
        "box: boot.start → host.ready": w["box_phases"].get("host.ready", 0) / 1000,
        "box: overlay entry": (w["box_phases"]["overlay.inside"] - w["box_phases"]["overlay.enter"]) / 1000 if "overlay.enter" in w["box_phases"] else None,
        "total → host answers": w["host_answers"] / 1000,
        "total → first terminal": w["first_terminal"] / 1000,
    }


def q(x, p):
    x = sorted(x); return x[min(len(x) - 1, int(round(p * (len(x) - 1))))]


def table(sets, html=False):
    keys = list(phases(rows(sets[0][1])[0]).keys())
    data = {label: [phases(w) for w in rows(p)] for label, p in sets}
    out = []
    if html:
        out.append("<div class=\"wrap\"><table><thead><tr><th>Phase</th>" + "".join(f"<th>{l}<br><small>n={len(v)}</small></th>" for l, v in data.items()) + "</tr></thead><tbody>")
    for k in keys:
        cells = []
        for label, ps in data.items():
            v = [p[k] for p in ps if p.get(k) is not None]
            cells.append(f"{statistics.median(v):.2f} / {q(v, .9):.2f} / {max(v):.2f}" if v else "—")
        out.append(f"<tr><td>{k}</td>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>" if html else f"{k:32} " + " | ".join(f"{l}: {c}" for l, c in zip(data, cells)))
    if html:
        out.append("</tbody></table></div>")
    return "\n".join(out)


if __name__ == "__main__":
    sets = [tuple(a.split("=", 1)) for a in sys.argv[1:]]
    print(table(sets))
