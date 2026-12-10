#!/usr/bin/env python3
"""Run as root on the test copy of a golden. ROOT is / on a box, a temp dir in the test.

  tree ROOT [SKIP..]  "<entries> <bytes> <digest> skipped=<sockets and fifos>" of the tree at ROOT,
                      without the absolute paths in SKIP and what is under them
  upper ROOT LIST     the same over the NUL-separated ROOT-relative paths in LIST
  manifest ROOT OUT   record this root, one "path<TAB>entry" line per path
  diff ROOT M         against M/b_old.tsv (the golden's image) and M/b_new.tsv (today's), write
                      M/upper.list, M/whiteouts.list, M/diff.json, M/packages.expected, and
                      M/status.merged when the golden changed a package; M/status.b_old and
                      M/status.b_new hold the two images' dpkg status
"""
import concurrent.futures, hashlib, json, os, re, stat, sys

SKIP = {
    "/proc", "/sys", "/dev", "/run", "/tmp", "/mnt", "/lost+found",
    "/workspace", "/home/ubuntu", "/var/lib/superset", "/var/lib/docker",
    "/var/lib/superset-overlay", "/var/log/superset",
    "/etc/superset", "/etc/codex", "/opt/superset", "/opt/agents",
    "/opt/google/chrome", "/usr/local/share/superset", "/opt/codex", "/opt/pdev",
    "/etc/hosts", "/etc/hostname", "/etc/resolv.conf",
}
# Copied by move.sh, or refilled by the bundle, or not files at all; the rest of SKIP is never copied.
ELSEWHERE = {
    "/proc", "/sys", "/dev", "/run", "/lost+found", "/workspace", "/home/ubuntu", "/var/lib/superset",
    "/var/lib/docker", "/var/lib/superset-overlay", "/etc/superset", "/opt/superset", "/opt/agents",
    "/opt/google/chrome", "/usr/local/share/superset",
}
STATUS = "/var/lib/dpkg/status"
# The box's own identity, which its image gave it: the moved box keeps it rather than today's image's.
IDENTITY = {"/etc/machine-id", "/var/lib/dbus/machine-id"}
# Skipped trees the new box's bundle fills. A link into one names the golden's bundle, e.g.
# /usr/local/bin/superset -> .../media/superset-<CLI version>, so the lower's own link is kept.
# /opt/codex and /opt/pdev are where bundles before 2026-12-02 unpacked those agents; boot now
# links them from /opt/agents instead.
BUNDLE_OWNED = ("/opt/superset", "/opt/agents", "/opt/google/chrome", "/usr/local/share/superset",
                "/opt/codex", "/opt/pdev")
UNREADABLE = []
# Conflict rule. "image": files never copied, today's copy is used; directories are kept. "golden":
# the golden's copy is used and is not a conflict. Anything else that both the golden and today's
# image changed is a conflict.
CONFLICT_RULE = {
    "image": re.compile(r"^/var/log/|^/var/cache/(?!debconf(/|$))|^/var/lib/dpkg/[^/]+-old$"),
    "golden": re.compile(r"^/etc/ssl/certs/(ca-certificates\.crt|java/cacerts)$|^/etc/ld\.so\.cache$|^/var/cache/debconf/"
                         r"|^/etc/mailcap$|^/usr/share/applications/(bamf-2\.index|mimeinfo\.cache)$"
                         r"|^/var/lib/apt/extended_states$"),
}


def mounts(root):
    if root != "/":
        return set()
    return {line.split()[4].replace("\\040", " ") for line in open("/proc/self/mountinfo")} - {"/"}


def walk(root, skip):
    stack = ["/"]
    while stack:
        d = stack.pop()
        try:
            names = os.listdir(root + d)
        except OSError as error:
            UNREADABLE.append("%s: %s" % (d, error.strerror))
            continue
        for n in names:
            p = os.path.join(d, n)
            if p in skip:
                continue
            try:
                st = os.lstat(root + p)
            except OSError as error:
                UNREADABLE.append("%s: %s" % (p, error.strerror))
                continue
            if not stat.S_ISDIR(st.st_mode) and CONFLICT_RULE["image"].match(p):
                continue
            yield p, st
            if stat.S_ISDIR(st.st_mode):
                stack.append(p)


def entry(full, st):
    m = st.st_mode
    if stat.S_ISREG(m):
        h = hashlib.sha256()
        with open(full, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        what = "f:" + h.hexdigest()
    elif stat.S_ISLNK(m):
        what = "l:" + os.readlink(full)
    elif stat.S_ISDIR(m):
        what = "d"
    elif stat.S_ISCHR(m) or stat.S_ISBLK(m):
        what = "c:%d" % st.st_rdev
    else:
        what = "o"
    xattrs = ",".join("%s=%s" % (k, os.getxattr(full, k, follow_symlinks=False).hex())
                      for k in sorted(os.listxattr(full, follow_symlinks=False)))
    return "%o|%d|%d|%s|%s" % (stat.S_IMODE(m), st.st_uid, st.st_gid, what, xattrs)


def digest(top, rels):
    """Entries, regular-file bytes and a sha256 over the paths RELS under TOP: kind, mode, owner,
    content or link target, and xattrs (capabilities and ACLs among them). Sockets and fifos are left
    out and counted: tar does not copy sockets. Hashes in 16 threads: a fresh fork fetches each block
    on first read, so one reader waits on latency."""
    def line(rel):
        full = os.path.join(top, rel)
        st = os.lstat(full)
        if stat.S_ISSOCK(st.st_mode) or stat.S_ISFIFO(st.st_mode):
            return None
        return st.st_size if stat.S_ISREG(st.st_mode) else 0, "%s\t%s" % (rel, entry(full, st))

    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        lines = list(pool.map(line, rels))
    kept = [l for l in lines if l]
    h = hashlib.sha256("\n".join(sorted(l for _, l in kept)).encode("utf-8", "surrogateescape"))
    print(len(kept), sum(n for n, _ in kept), h.hexdigest()[:16], "skipped=%d" % (len(lines) - len(kept)))


def tree(top, skip):
    dev, rels = os.lstat(top).st_dev, []
    for d, dirs, files in os.walk(top, onerror=lambda error: UNREADABLE.append(str(error))):
        dirs[:] = [x for x in dirs if os.lstat(os.path.join(d, x)).st_dev == dev]
        dirs[:] = [x for x in dirs if os.path.join(d, x) not in skip]
        rels += [os.path.relpath(p, top) for p in (os.path.join(d, n) for n in dirs + files) if p not in skip]
    digest(top, rels)


def load(path):
    out = {}
    with open(path, encoding="utf-8", errors="surrogateescape") as f:
        for line in f:
            p, e = line.rstrip("\n").split("\t", 1)
            out[p] = e
    return out


def stanzas(text):
    out = {}
    for block in text.split("\n\n"):
        m = re.search(r"^Package: (.+)$", block, re.M)
        if m:
            a = re.search(r"^Architecture: (.+)$", block, re.M)
            out[(m.group(1), a.group(1) if a else "")] = block.strip("\n")
    return out


def read(path):
    if not os.path.exists(path):
        return ""
    with open(path, encoding="utf-8", errors="surrogateescape") as f:
        return f.read()


def status(root, m):
    """Per package, as for files: the golden's stanza when it differs from the old image's, none
    when the golden removed it, else today's."""
    new_text = read(os.path.join(m, "status.b_new"))
    new, old = stanzas(new_text), stanzas(read(os.path.join(m, "status.b_old")))
    box = stanzas(read(root.rstrip("/") + STATUS))
    golden = {k for k in old.keys() | box.keys() if box.get(k) != old.get(k)}
    merged = {k: v for k, v in new.items() if k not in golden}
    merged.update({k: box[k] for k in sorted(golden) if k in box})
    if golden:
        with open(os.path.join(m, "status.merged"), "w", encoding="utf-8", errors="surrogateescape") as out:
            out.write("\n\n".join(merged.values()) + "\n\n")
    with open(os.path.join(m, "packages.expected"), "w") as out:
        for (name, arch), v in sorted(merged.items()):
            version = re.search(r"^Version: (.+)$", v, re.M)
            if re.search(r"^Status: install ok installed$", v, re.M) and version:
                out.write("%s:%s=%s\n" % (name, arch, version.group(1)))
    return golden, {name for name, arch in golden if (name, arch) in box}


def info_of(p):
    """The package a dpkg info file belongs to, e.g. /var/lib/dpkg/info/libc6:amd64.list is libc6."""
    if not p.startswith("/var/lib/dpkg/info/"):
        return None
    return os.path.basename(p).rsplit(".", 1)[0].split(":")[0]


def bundle_file(prefix, p, new, what):
    """A file setup apply-rootfs installs, or its .hash: today's image has the sidecar, so the wake's
    bundle installs its own copy. An image baked before the bundle shipped the file does not have it,
    and a sidecar on the box alone is the user's. A tool whose content is not what its sidecar says
    was edited: apply-rootfs keeps an edit until the bundle changes the file, so it is copied."""
    tool = p[:-len(".hash")] if p.endswith(".hash") else p
    if tool + ".hash" not in new:
        return False
    if p != tool:
        return True
    try:
        with open(prefix + tool + ".hash", encoding="utf-8") as f:
            return what == "f:" + f.read().strip()
    except OSError:
        return False


def into_bundle(p, what):
    if not what.startswith("l:"):
        return False
    target = os.path.normpath(os.path.join(os.path.dirname(p), what[2:]))
    return any(target == d or target.startswith(d + "/") for d in BUNDLE_OWNED)


def diff(root, m):
    root = root.rstrip("/") or "/"
    prefix = "" if root == "/" else root
    old = load(os.path.join(m, "b_old.tsv"))
    new = load(os.path.join(m, "b_new.tsv"))
    skip = SKIP | mounts(root)
    changed, conflicts, kinds, bundle_links, dropped, sockets = [], [], {}, [], [], []
    # A package whose stanza the merge takes from the golden takes its info files from it too, or
    # dpkg lists a package whose .list the lower may not have.
    golden, from_golden = status(root, m)
    for p, st in walk(prefix, skip):
        e = entry(prefix + p, st)
        kinds[p] = e.split("|")[3]
        if stat.S_ISSOCK(st.st_mode):
            sockets.append(p)
            continue
        if info_of(p) in from_golden or p in IDENTITY:
            changed.append(p)
            continue
        if old.get(p) == e and p not in new and not stat.S_ISDIR(st.st_mode):
            dropped.append(p)
        if p == STATUS or old.get(p) == e or new.get(p) == e:
            continue
        # The old image may predate the bundle making this link; today's image making it shows it does.
        was_link = old.get(p, "|||").split("|")[3].startswith("l:")
        today_link = into_bundle(p, new.get(p, "|||").split("|")[3])
        if ((was_link or today_link) and into_bundle(p, kinds[p])) or bundle_file(prefix, p, new, kinds[p]):
            bundle_links.append(p)
            continue
        changed.append(p)
        if old.get(p) != new.get(p) and not CONFLICT_RULE["golden"].match(p):
            conflicts.append(p)

    def under(p, test):
        d = os.path.dirname(p)
        while d != "/":
            if test(d):
                return True
            d = os.path.dirname(d)
        return False

    gone = {p for p in old if p not in kinds and p in new and p not in skip and not under(p, skip.__contains__)
            and not CONFLICT_RULE["image"].match(p)}
    # A file or link that replaced a directory hides everything under it; no whiteout goes there.
    whiteouts = sorted(p for p in gone if os.path.dirname(p) not in gone
                       and not under(p, lambda d: kinds.get(d, "d") != "d"))
    listed = set(changed)
    for p in changed + whiteouts:
        d = os.path.dirname(p)
        while d != "/" and d not in listed:
            listed.add(d)
            d = os.path.dirname(d)
    with open(os.path.join(m, "upper.list"), "wb") as out:
        for p in sorted(listed):
            out.write(os.fsencode(p.lstrip("/")) + b"\0")
    with open(os.path.join(m, "dropped.list"), "w", encoding="utf-8", errors="surrogateescape") as out:
        out.write("".join(p + "\n" for p in sorted(dropped + bundle_links)))
    with open(os.path.join(m, "whiteouts.list"), "wb") as out:
        for p in whiteouts:
            out.write(os.fsencode(p) + b"\0")
    report = {"upperPaths": len(listed), "whiteouts": len(whiteouts),
              "conflicts": sorted(conflicts), "statusFromGolden": len(golden),
              "droppedWithImage": len(dropped),
              "bundleLinks": sorted(bundle_links), "sockets": sorted(sockets),
              "notCopied": sorted(p for p in SKIP - ELSEWHERE if os.path.lexists(prefix + p))
              + ["/var/log", "/var/cache"]}
    with open(os.path.join(m, "diff.json"), "w") as out:
        json.dump(report, out)


if __name__ == "__main__":
    cmd, root = sys.argv[1], sys.argv[2]
    if cmd == "manifest":
        prefix = "" if root.rstrip("/") == "" else root.rstrip("/")
        with open(sys.argv[3], "w", encoding="utf-8", errors="surrogateescape") as out:
            for p, st in walk(prefix, SKIP | mounts(root)):
                out.write(p + "\t" + entry(prefix + p, st) + "\n")
    elif cmd == "diff":
        diff(root, sys.argv[3])
    elif cmd == "tree":
        tree(root, set(sys.argv[3:]))
    elif cmd == "upper":
        with open(sys.argv[3], "rb") as f:
            digest(root, [os.fsdecode(p) for p in f.read().split(b"\0") if p])
    if UNREADABLE:
        sys.exit("%d paths unreadable, first: %s" % (len(UNREADABLE), "; ".join(UNREADABLE[:5])))
