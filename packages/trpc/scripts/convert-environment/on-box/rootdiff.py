#!/usr/bin/env python3
"""Run as root on the test copy of a golden.

  manifest OUT     record this root
  diff MODE M      write M/upper.list, M/whiteouts.list, M/report.txt
     MODE new      : changed vs M/b_old.tsv (the golden's image), minus bundle-owned
                     paths, minus paths equal to M/b_new.tsv (today's image)
     MODE fallback : changed vs M/b_new.tsv, minus bundle-owned paths, minus files of a
                     package in today's image whose bytes still match dpkg's md5sums
  status MODE M    write M/status.merged: today's status plus the packages this box added
"""
import base64, hashlib, os, re, stat, sys

SKIP = {
    "/proc", "/sys", "/dev", "/run", "/tmp", "/mnt", "/lost+found",
    "/workspace", "/home/ubuntu", "/var/lib/superset", "/var/lib/docker",
    "/var/lib/superset-overlay", "/var/log/superset",
    "/etc/superset", "/etc/codex", "/opt/superset", "/opt/agents",
    "/opt/google/chrome", "/usr/local/share/superset",
    "/etc/hosts", "/etc/hostname", "/etc/resolv.conf",
}
STATUS = "/var/lib/dpkg/status"


def mounts():
    out = set()
    for line in open("/proc/self/mountinfo"):
        target = line.split()[4].replace("\\040", " ")
        if target != "/":
            out.add(target)
    return out


def walk(skip):
    stack = ["/"]
    while stack:
        d = stack.pop()
        try:
            names = os.listdir(d)
        except OSError:
            continue
        for n in names:
            p = os.path.join(d, n)
            if p in skip:
                continue
            try:
                st = os.lstat(p)
            except OSError:
                continue
            yield p, st
            if stat.S_ISDIR(st.st_mode):
                stack.append(p)


def entry(p, st):
    m = st.st_mode
    if stat.S_ISREG(m):
        h = hashlib.sha256()
        with open(p, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        what = "f:" + h.hexdigest()
    elif stat.S_ISLNK(m):
        what = "l:" + os.readlink(p)
    elif stat.S_ISDIR(m):
        what = "d"
    elif stat.S_ISCHR(m) or stat.S_ISBLK(m):
        what = "c:%d" % st.st_rdev
    else:
        what = "o"
    try:
        caps = os.getxattr(p, "security.capability", follow_symlinks=False).hex()
    except OSError:
        caps = ""
    return "%o|%d|%d|%s|%s" % (stat.S_IMODE(m), st.st_uid, st.st_gid, what, caps)


def load(path):
    out = {}
    with open(path, encoding="utf-8", errors="surrogateescape") as f:
        for line in f:
            p, e = line.rstrip("\n").split("\t", 1)
            out[p] = e
    return out


def bundle_owned():
    owned = set()
    tsv = "/opt/superset/bundle/current/tools.tsv"
    if os.path.exists(tsv):
        for line in open(tsv):
            cols = line.rstrip("\n").split("\t")
            if len(cols) == 4:
                dest = base64.b64decode(cols[3]).decode("utf-8", "surrogateescape")
                owned.update({dest, dest + ".hash"})
    return owned


def stanzas(path):
    out = {}
    if not os.path.exists(path):
        return out
    for block in open(path, encoding="utf-8", errors="surrogateescape").read().split("\n\n"):
        m = re.search(r"^Package: (.+)$", block, re.M)
        if m:
            a = re.search(r"^Architecture: (.+)$", block, re.M)
            out[(m.group(1), a.group(1) if a else "")] = block.strip("\n")
    return out


def dpkg_unchanged(new_packages):
    """Files of packages also in the new image whose bytes match this box's md5sums."""
    keep_out = set()
    info = "/var/lib/dpkg/info"
    for name in os.listdir(info):
        if not name.endswith(".md5sums"):
            continue
        pkg = name[: -len(".md5sums")].split(":")[0]
        if pkg not in new_packages:
            continue
        for line in open(os.path.join(info, name), encoding="utf-8", errors="surrogateescape"):
            parts = line.rstrip("\n").split(None, 1)
            if len(parts) != 2:
                continue
            md5, rel = parts
            p = "/" + rel
            try:
                with open(p, "rb") as f:
                    if hashlib.md5(f.read()).hexdigest() == md5:
                        keep_out.add(p)
            except OSError:
                pass
        for suffix in (".md5sums", ".list", ".conffiles", ".postinst", ".preinst", ".postrm", ".prerm", ".triggers", ".shlibs", ".symbols", ".templates", ".config", ".triggers"):
            for cand in (os.path.join(info, pkg + suffix), os.path.join(info, name[: -len(".md5sums")] + suffix)):
                keep_out.add(cand)
    return keep_out


def diff(mode, m):
    b_new = load(os.path.join(m, "b_new.tsv"))
    ref = load(os.path.join(m, "b_old.tsv")) if mode == "new" else b_new
    skip = SKIP | mounts()
    owned = bundle_owned()
    dropped_dpkg = set()
    if mode == "fallback":
        new_pk = {k[0] for k in stanzas(os.path.join(m, "status.b_new"))}
        dropped_dpkg = dpkg_unchanged(new_pk)
    changed, seen, conflicts, frozen = [], set(), [], 0
    reasons = {"owned": 0, "equals_new": 0, "dpkg": 0}
    for p, e in ((p, entry(p, st)) for p, st in walk(skip)):
        seen.add(p)
        if ref.get(p) == e:
            continue
        if p in owned:
            reasons["owned"] += 1
            continue
        if mode == "new" and b_new.get(p) == e:
            reasons["equals_new"] += 1
            continue
        if mode == "fallback" and p in dropped_dpkg and not e.split("|")[3] == "d":
            reasons["dpkg"] += 1
            continue
        if p == STATUS:
            continue
        changed.append(p)
        if mode == "new" and ref.get(p) != b_new.get(p):
            conflicts.append(p)
        if mode == "fallback" and p in b_new and not e.split("|")[3] == "d":
            frozen += 1

    def skipped(p):
        while p != "/":
            if p in skip:
                return True
            p = os.path.dirname(p)
        return False

    gone = sorted(p for p in ref if p not in seen and not skipped(p) and (mode != "new" or p in b_new))
    gone_set = set(gone)
    top = [p for p in gone if os.path.dirname(p) not in gone_set]
    listed = set(changed)
    for p in changed + top:
        d = os.path.dirname(p)
        while d != "/" and d not in listed:
            listed.add(d)
            d = os.path.dirname(d)
    with open(os.path.join(m, "upper.list"), "wb") as out:
        for p in sorted(listed):
            out.write(os.fsencode(p.lstrip("/")) + b"\0")
    with open(os.path.join(m, "whiteouts.list"), "wb") as out:
        for p in top:
            out.write(os.fsencode(p) + b"\0")
    with open(os.path.join(m, "report.txt"), "w") as out:
        out.write("RESULT mode=%s changed=%d upper=%d whiteouts=%d conflicts=%d frozen=%d owned=%d equals_new=%d dpkg=%d\n"
                  % (mode, len(changed), len(listed), len(top), len(conflicts), frozen,
                     reasons["owned"], reasons["equals_new"], reasons["dpkg"]))
        for p in conflicts:
            out.write("CONFLICT %s\n" % p)
        for p in sorted(changed):
            out.write("UPPER %s\n" % p)
    print(open(os.path.join(m, "report.txt")).readline().strip())


def status(mode, m):
    """Today's image status, plus the stanzas this box added since its image."""
    new = stanzas(os.path.join(m, "status.b_new"))
    base = stanzas(os.path.join(m, "status.b_old")) if mode == "new" else new
    box = stanzas(STATUS)
    added = [k for k, v in box.items() if base.get(k) != v and k not in new]
    clash = [k for k, v in box.items() if base.get(k) != v and k in new and new[k] != v]
    with open(os.path.join(m, "status.merged"), "w", encoding="utf-8", errors="surrogateescape") as out:
        out.write("\n\n".join(list(new.values()) + [box[k] for k in added]) + "\n")
    print("STATUS added=%d kept_new_for=%d" % (len(added), len(clash)))


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "manifest":
        with open(sys.argv[2], "w", encoding="utf-8", errors="surrogateescape") as out:
            for p, st in walk(SKIP | mounts()):
                out.write(p + "\t" + entry(p, st) + "\n")
    elif cmd == "diff":
        diff(sys.argv[2], sys.argv[3])
    elif cmd == "status":
        status(sys.argv[2], sys.argv[3])
