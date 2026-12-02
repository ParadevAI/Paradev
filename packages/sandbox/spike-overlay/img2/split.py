"""split.py <workspace> <home> <out> <parts> <budget-bytes>
Moves every node_modules tree under <workspace> and the bun cache under <home> into <parts> directories
(<out>/<n>/ws/... and <out>/<n>/home/...), packing packages (including each entry of bun's isolated store, node_modules/.bun) largest first into the emptiest part, so each
part becomes one image layer under VCR's 2 GB compressed limit. The packing depends only on the installed
packages, so the same lockfile gives the same layers and a cached build reuses them."""
import os, shutil, sys

ws, home, out, parts, budget = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])


def size(p):
    total = 0
    for d, _, files in os.walk(p):
        for f in files:
            try:
                total += os.lstat(os.path.join(d, f)).st_size
            except OSError:
                pass
    return total


def units():
    for d, dirs, _ in os.walk(ws):
        dirs.sort()
        if "node_modules" in dirs:
            nm = os.path.join(d, "node_modules")
            for e in sorted(os.listdir(nm)):
                p = os.path.join(nm, e)
                if (e.startswith("@") or e == ".bun") and os.path.isdir(p) and not os.path.islink(p):
                    for s in sorted(os.listdir(p)):
                        yield ("ws", os.path.relpath(os.path.join(p, s), ws))
                else:
                    yield ("ws", os.path.relpath(p, ws))
            dirs.remove("node_modules")
        dirs[:] = [x for x in dirs if x != ".git"]
    cache = os.path.join(home, ".bun", "install", "cache")
    if os.path.isdir(cache):
        for e in sorted(os.listdir(cache)):
            yield ("home", os.path.relpath(os.path.join(cache, e), home))


root = {"ws": ws, "home": home}
items = sorted(((size(os.path.join(root[k], r)), k, r) for k, r in units()), key=lambda x: (-x[0], x[1], x[2]))
load = [0] * parts
for n in range(parts):
    for k in root:
        os.makedirs(os.path.join(out, str(n + 1), k), exist_ok=True)
for sz, k, r in items:
    n = min(range(parts), key=lambda i: (load[i], i))
    load[n] += sz
    dst = os.path.join(out, str(n + 1), k, r)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    os.rename(os.path.join(root[k], r), dst)
for n, l in enumerate(load):
    print(f"part {n + 1}: {l / 1e9:.2f} GB raw{'  OVER BUDGET' if l > budget else ''}")
