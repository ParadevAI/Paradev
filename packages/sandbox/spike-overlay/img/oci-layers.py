"""oci-layers.py <upper> <out>: an overlay upper as zstd OCI layers. Whiteouts become .wh. entries.
Hard-linked files stay in one layer; layers are split by top-level path to stay under VCR's 2 GB."""
import hashlib, json, os, stat, subprocess, sys, tarfile

upper, out = sys.argv[1], sys.argv[2]
GROUPS = [("home", ["home"]), ("workspace", ["workspace"]), ("rest", None)]


class Hasher:
    def __init__(self, sink):
        self.sink, self.h, self.n = sink, hashlib.sha256(), 0

    def write(self, b):
        self.h.update(b); self.n += len(b); return self.sink.write(b)


def entries(roots):
    for top in sorted(os.listdir(upper)):
        if roots is None and any(top == g for _, rs in GROUPS if rs for g in rs):
            continue
        if roots is not None and top not in roots:
            continue
        base = os.path.join(upper, top)
        yield top, base
        if os.path.isdir(base) and not os.path.islink(base):
            for d, dirs, files in os.walk(base):
                dirs.sort(); files.sort()
                for n in dirs + files:
                    p = os.path.join(d, n)
                    yield os.path.relpath(p, upper), p


def layer(name, roots):
    path = os.path.join(out, f"{name}.tar.zst")
    z = subprocess.Popen(["zstd", "-q", "-T0", "-3", "-o", path, "-f"], stdin=subprocess.PIPE)
    hz = Hasher(z.stdin)
    count = 0
    with tarfile.open(fileobj=hz, mode="w|", format=tarfile.PAX_FORMAT) as t:
        for arc, p in entries(roots):
            st = os.lstat(p)
            if stat.S_ISCHR(st.st_mode) and st.st_rdev == 0:
                ti = tarfile.TarInfo(os.path.join(os.path.dirname(arc), ".wh." + os.path.basename(arc)))
                t.addfile(ti); count += 1; continue
            t.add(p, arcname=arc, recursive=False); count += 1
            if stat.S_ISDIR(st.st_mode):
                try:
                    if os.getxattr(p, "trusted.overlay.opaque", follow_symlinks=False) == b"y":
                        t.addfile(tarfile.TarInfo(os.path.join(arc, ".wh..wh..opq"))); count += 1
                except OSError:
                    pass
    z.stdin.close(); z.wait()
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            digest.update(b)
    return {"file": path, "diff_id": "sha256:" + hz.h.hexdigest(), "digest": "sha256:" + digest.hexdigest(),
            "size": os.path.getsize(path), "uncompressed": hz.n, "entries": count, "name": name}


res = [layer(n, r) for n, r in GROUPS]
res = [r for r in res if r["entries"]]
json.dump(res, open(os.path.join(out, "layers.json"), "w"))
for r in res:
    print(f"{r['name']}: {r['entries']} entries, {r['uncompressed']/1e9:.2f} GB -> {r['size']/1e9:.2f} GB zstd")
