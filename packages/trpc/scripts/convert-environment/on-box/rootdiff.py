#!/usr/bin/env python3
"""Run as root on the test copy of a golden. ROOT is / on a box, a temp dir in the test.

  tree ROOT [SKIP..]  "<entries> <bytes> <digest> skipped=<sockets and fifos>" of the tree at ROOT,
                      without the absolute paths in SKIP and what is under them
  upper ROOT LIST     the same over the NUL-separated ROOT-relative paths in LIST
  manifest ROOT OUT   record this root, one "path<TAB>entry" line per path
  accounts ROOT OUT   the account files of this root as one JSON object, path to content
  lists ROOT OUT      one "stem<TAB>path" line per path a dpkg .list of this root names
  diff ROOT M         against M/b_old.tsv (the golden's image) and M/b_new.tsv (today's), write
                      M/upper.list, M/whiteouts.list, M/diff.json, M/packages.expected, and
                      M/status.merged when the golden changed a package; M/status.b_old and
                      M/status.b_new hold the two images' dpkg status, M/accounts.b_old.json and
                      M/accounts.b_new.json their account files, M/lists.b_new today's dpkg
                      lists, and an account file both changed is written merged to M/accounts/<path>
"""
import concurrent.futures, fnmatch, hashlib, json, os, re, stat, subprocess, sys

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
# Skipped trees the new box's bundle fills. A link into one names the golden's bundle, e.g.
# /usr/local/bin/superset -> .../media/superset-<CLI version>, so the lower's own link is kept.
# /opt/codex and /opt/pdev are where bundles before 2026-12-02 unpacked those agents; boot now
# links them from /opt/agents instead.
BUNDLE_OWNED = ("/opt/superset", "/opt/agents", "/opt/google/chrome", "/usr/local/share/superset",
                "/opt/codex", "/opt/pdev")
UNREADABLE = []
# Never copied: today's image has its own. Listed in notCopied when the golden has them.
IMAGE_OWNED = ("/root/.npm/_cacache", "/root/.npm/_logs", "/var/lib/colord", "/etc/machine-id",
               "/var/lib/dbus/machine-id")
# Conflict rule. "image": files never copied, today's copy is used; directories are kept. "golden":
# the golden's copy is used and is not a conflict. Anything else that both the golden and today's
# image changed is a conflict.
CONFLICT_RULE = {
    "image": re.compile(r"^/var/log/|^/var/cache/(?!debconf(/|$))|^/var/lib/dpkg/[^/]+-old$"
                        + "".join("|^%s(?:/|$)" % re.escape(d) for d in IMAGE_OWNED)),
    "golden": re.compile(r"^/etc/ssl/certs/(ca-certificates\.crt|java/cacerts)$|^/etc/ld\.so\.cache$|^/var/cache/debconf/"
                         r"|^/etc/mailcap$|^/usr/share/applications/(bamf-2\.index|mimeinfo\.cache)$"
                         r"|^/var/lib/apt/extended_states$|^/etc/gitconfig$"),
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


DIGEST_CHUNK = int(os.environ.get("TREE_CHUNK") or 4096)


def digest(top, rels):
    """Entries, regular-file bytes and a sha256 over the paths RELS under TOP: kind, mode, owner,
    content or link target, and xattrs (capabilities and ACLs among them). Sockets and fifos are left
    out and counted: tar does not copy sockets. Hashes in 16 threads: a fresh fork fetches each block
    on first read, so one reader waits on latency. Only the sorted paths are held: entries are hashed
    in path order, DIGEST_CHUNK at a time, as a big home does not fit in memory as entry lines."""
    def line(rel):
        full = os.path.join(top, rel)
        st = os.lstat(full)
        if stat.S_ISSOCK(st.st_mode) or stat.S_ISFIFO(st.st_mode):
            return None
        return st.st_size if stat.S_ISREG(st.st_mode) else 0, rel, "%s\t%s" % (rel, entry(full, st))

    def add(h, text):
        if h[1]:
            h[0].update(b"\n")
        h[0].update(text.encode("utf-8", "surrogateescape"))
        h[1] = True

    rels.sort()
    whole, buckets, kept, size = [hashlib.sha256(), False], {}, 0, 0
    paths = os.environ.get("TREE_PATHS")
    paths = open(paths, "w", encoding="utf-8", errors="surrogateescape") if paths else None
    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        for at in range(0, len(rels), DIGEST_CHUNK):
            for got in pool.map(line, rels[at:at + DIGEST_CHUNK]):
                if not got:
                    continue
                n, rel, l = got
                kept, size = kept + 1, size + n
                add(whole, l)
                b = buckets.setdefault("/".join(rel.split("/")[:2]), [0, 0, [hashlib.sha256(), False]])
                b[0], b[1] = b[0] + 1, b[1] + n
                add(b[2], l)
                if paths:
                    paths.write(rel + "\n")
    if paths:
        paths.close()
    if os.environ.get("TREE_BUCKETS"):
        with open(os.environ["TREE_BUCKETS"], "w", encoding="utf-8", errors="surrogateescape") as out:
            for k, (c, n, h) in sorted(buckets.items()):
                out.write("%s\t%d\t%d\t%s\n" % (k, c, n, h[0].hexdigest()[:16]))
    print(kept, size, whole[0].hexdigest()[:16], "skipped=%d" % (len(rels) - kept))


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


# Account files are merged per entry, like the package database. The value is the index of the
# field that only records when a password last changed, which a boot or package rewrites.
ACCOUNTS = {
    "/etc/passwd": None, "/etc/passwd-": None, "/etc/group": None, "/etc/group-": None,
    "/etc/shadow": 2, "/etc/shadow-": 2, "/etc/gshadow": None, "/etc/gshadow-": None,
}
ACCOUNT_IDS = {"/etc/passwd", "/etc/passwd-", "/etc/group", "/etc/group-"}


def entries(text):
    out = {}
    for line in text.splitlines():
        if line and not line.startswith("#"):
            out.setdefault(line.split(":", 1)[0], line)
    return out


def duplicates(text):
    names = [line.split(":", 1)[0] for line in text.splitlines() if line and not line.startswith("#")]
    return {n for n in names if names.count(n) > 1}


def owners(by_name):
    out = {}
    for name, line in by_name.items():
        fields = (line or "").split(":")
        if len(fields) > 2:
            out.setdefault(fields[2], set()).add(name)
    return out


def merge_accounts(path, old_text, new_text, box_text):
    """Per name: the golden's entry when it added, changed or removed it, else today's. A name both
    changed differently, or an id the merge gives two names, is a conflict. Returns (text, reasons)."""
    old, new, box = entries(old_text), entries(new_text), entries(box_text)
    noise = ACCOUNTS[path]

    def same(a, b):
        if a is None or b is None or noise is None:
            return a == b
        fa, fb = a.split(":"), b.split(":")
        # lastchg 0 forces a password change at the next login.
        return len(fa) == len(fb) and all(x == y for i, (x, y) in enumerate(zip(fa, fb))
                                          if i != noise or "0" in (x, y))

    taken = {}
    reasons = ["duplicate %s" % n for n in sorted(duplicates(old_text) | duplicates(new_text) | duplicates(box_text))]
    for name in list(new) + [n for n in box if n not in new] + [n for n in old if n not in new and n not in box]:
        if name in taken:
            continue
        o, n, b = old.get(name), new.get(name), box.get(name)
        if same(b, o) or same(b, n):
            taken[name] = n
        elif same(n, o):
            taken[name] = b
        else:
            reasons.append(name)
    if path in ACCOUNT_IDS:
        merged, ours, image = owners(taken), owners(box), owners(new)
        for i, names in sorted(merged.items()):
            if len(names) > 1 and not (names <= ours.get(i, set()) or names <= image.get(i, set())):
                reasons.append("id %s is %s" % (i, " and ".join(sorted(names))))
    if reasons:
        return None, reasons
    return "".join(line + "\n" for line in taken.values() if line is not None), []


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


def version_of(stanza):
    hit = re.search(r"^Version: (.+)$", stanza or "", re.M)
    return hit.group(1) if hit else None


def newer(a, b):
    return bool(a and b) and subprocess.run(["dpkg", "--compare-versions", a, "gt", b]).returncode == 0


def apt_pins(root):
    """The package patterns of every apt preferences stanza with a Pin line."""
    d = root.rstrip("/") + "/etc/apt/preferences.d"
    files = [root.rstrip("/") + "/etc/apt/preferences"] + sorted(
        os.path.join(d, f) for f in (os.listdir(d) if os.path.isdir(d) else [])
        if re.fullmatch(r"[A-Za-z0-9_.-]+", f) and ("." not in f or f.endswith(".pref")))
    out = []
    for block in (b for f in files for b in re.split(r"\n[ \t]*\n", read(f))):
        names = re.search(r"^Package:[ \t]*(\S.*)$", block, re.M | re.I)
        if names and re.search(r"^Pin:", block, re.M | re.I):
            out += names.group(1).split()
    return out


def apt_pinned(key, stanza, pins):
    """Whether a pin names the package as name, name:arch, or src: its source package."""
    name, arch = key
    source = re.search(r"^Source:[ \t]*(\S+)", stanza or "", re.M | re.I)
    names = [name, "%s:%s" % (name, arch), "src:" + (source.group(1) if source else name)]

    def match(p, n):
        return re.search(p[1:-1], n) if len(p) > 1 and p[0] == p[-1] == "/" else fnmatch.fnmatchcase(n, p)

    return any(match(p, n) for p in pins for n in names)


def status(root, m):
    """Per package, as for files: the golden's stanza when it differs from the old image's, none
    when the golden removed it, else today's. Today's also when today's image has the package at a
    newer version than the golden, the golden has it installed and the user neither holds nor pins
    it: the golden's files of it are then not copied either. Returns the golden's packages, those
    taken from today, and those held: today's is newer but the package is held, pinned or not
    installed, so their files conflict."""
    new_text = read(os.path.join(m, "status.b_new"))
    new, old = stanzas(new_text), stanzas(read(os.path.join(m, "status.b_old")))
    box = stanzas(read(root.rstrip("/") + STATUS))
    changed = {k for k in old.keys() | box.keys() if box.get(k) != old.get(k)}
    newer_today = {k for k in changed if k in box and k in new and newer(version_of(new[k]), version_of(box[k]))}
    pins = apt_pins(root)
    today = {k for k in newer_today
             if re.search(r"^Status: install ok installed$", box[k], re.M) and not apt_pinned(k, box[k], pins)}
    held = newer_today - today
    golden = changed - today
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
    return golden, today, held


def of_packages(stem, packages):
    """The (name, arch) pairs of PACKAGES an info file stem names: libc6:amd64 is that pair, and a
    stem without an arch belongs to the packages of that name."""
    name, _, arch = stem.partition(":")
    return {(name, arch)} & packages if arch else {k for k in packages if k[0] == name}


def lists(prefix):
    """Each dpkg .list under PREFIX as (stem, its paths)."""
    info = prefix + "/var/lib/dpkg/info"
    return [(f[:-len(".list")], read(os.path.join(info, f)).splitlines())
            for f in sorted(os.listdir(info) if os.path.isdir(info) else []) if f.endswith(".list")]


def owned_by(listed, packages):
    """Each path LISTED, (stem, paths) pairs, puts under PACKAGES, with the packages that list it."""
    out = {}
    for stem, paths in listed:
        keys = of_packages(stem, packages)
        for p in paths if keys else []:
            out.setdefault(p, set()).update(keys)
    return out


def local_diversions(prefix):
    """The paths dpkg-divert --local moved, both where they were and where they went."""
    lines = read(prefix + "/var/lib/dpkg/diversions").splitlines()
    return {p for i in range(0, len(lines) - 2, 3) if lines[i + 2] == ":" for p in lines[i:i + 2]}


def conffile(p, stanza):
    return bool(re.search(r"^ %s [0-9a-f]{32}" % re.escape(p), stanza or "", re.M))


def edited_by_image(p, keys, old, new):
    """Whether today's image changed P apart from installing its package: the package is as the old
    image had it, or P is one of its conffiles, which an image's build edits."""
    return any(new.get(k) == old.get(k) or conffile(p, new.get(k)) for k in keys)


def info_of(p):
    """The stem of a dpkg info file, e.g. /var/lib/dpkg/info/libc6:amd64.list is libc6:amd64."""
    if not p.startswith("/var/lib/dpkg/info/"):
        return None
    return os.path.basename(p).rsplit(".", 1)[0]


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


# Self-contained installs: when the golden changed one, its whole tree is taken, never mixed file by
# file with today's, so the user's node, npm or bun stays the version they had.
# Node's release unpacks into /usr/local as one install: these paths are taken from the golden
# together. Only node, its headers, npm and corepack decide that; the release files and the links
# in /usr/local/bin into them follow them.
# Global npm packages are their own trees.
NODE = re.compile(r"^/usr/local/(?:bin/node|include/node|lib/node_modules/(?:npm|corepack)|CHANGELOG\.md|LICENSE"
                  r"|README\.md|share/man/man1/node\.1|share/doc/node|share/systemtap/tapset/node\.stp)(?:/|$)")
NODE_TRIGGERS = re.compile(r"^/usr/local/(?:bin/node|include/node|lib/node_modules/(?:npm|corepack))(?:/|$)")
GOLDEN_TREES = re.compile(r"^(/usr/local/lib/node_modules/(?:@[^/]+/[^/]+|[^/.@][^/]*))(?:/|$)")


def candidates(p, what):
    """P, then the target of a link P in /usr/local/bin."""
    out = [p]
    if what.startswith("l:") and os.path.dirname(p) == "/usr/local/bin":
        out.append(os.path.normpath(os.path.join("/usr/local/bin", what[2:])))
    return out


def tree_of(p, what):
    """The tree P is part of, or None. A link in /usr/local/bin outside every tree is part of the
    tree it points into."""
    for q in candidates(p, what):
        if NODE.match(q):
            return "node"
        hit = GOLDEN_TREES.match(q)
        if hit:
            return hit.group(1)
    return None


def triggers(p, what):
    """Whether the golden changing P makes it take P's tree."""
    return tree_of(p, what) != "node" or bool(NODE_TRIGGERS.match(p))


def by_tree(manifest):
    out = {}
    for p, e in manifest.items():
        t = tree_of(p, e.split("|")[3])
        if t:
            out.setdefault(t, {})[p] = e
    return out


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
    accounts_merged, trees, taken = [], {}, []
    # A package whose stanza the merge takes from the golden takes its info files from it too, or
    # dpkg lists a package whose .list the lower may not have.
    golden, from_today, held = status(root, m)
    old_status, new_status = (stanzas(read(os.path.join(m, "status.b_" + side))) for side in ("old", "new"))
    box_status = stanzas(read(prefix + STATUS))
    from_golden = {k for k in golden if k in box_status}
    today_lists = os.path.join(m, "lists.b_new")
    if not os.path.exists(today_lists):
        sys.exit("no %s: today's image's dpkg lists are needed" % today_lists)
    by_stem = {}
    for line in read(today_lists).splitlines():
        stem, _, path = line.partition("\t")
        by_stem.setdefault(stem, []).append(path)
    # A path the user moved aside with dpkg-divert --local is theirs, whichever package lists it.
    diverted = local_diversions(prefix)
    golden_owned = {p: k for p, k in owned_by(lists(prefix), from_golden - held).items() if p not in diverted}
    today_owned = {}
    for listed in (lists(prefix), by_stem.items()):
        for p, keys in owned_by(listed, from_today).items():
            if p not in diverted:
                today_owned.setdefault(p, set()).update(keys)

    def today_file(p):
        """A path of a package taken from today, unless a conffile: a user's edit or delete stands."""
        return p in today_owned and not any(
            conffile(p, s.get(k)) for k in today_owned[p] for s in (new_status, box_status))

    images = {}
    for side in ("old", "new"):
        path = os.path.join(m, "accounts.b_%s.json" % side)
        if not os.path.exists(path):
            sys.exit("no %s: the account files of each image are needed" % path)
        images[side] = json.loads(read(path) or "{}")
    for p, st in walk(prefix, skip):
        e = entry(prefix + p, st)
        kinds[p] = e.split("|")[3]
        if stat.S_ISSOCK(st.st_mode):
            sockets.append(p)
            continue
        t = tree_of(p, kinds[p])
        if t:
            trees.setdefault(t, {})[p] = e
        if info_of(p) and of_packages(info_of(p), from_golden):
            changed.append(p)
            continue
        if info_of(p) and of_packages(info_of(p), from_today):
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
        # A file of a package today's image has at a newer version is today's, unless it is a conffile.
        if p in new and today_file(p):
            continue
        changed.append(p)
        # A file of a package whose stanza the merge takes from the golden follows the golden too.
        if old.get(p) == new.get(p) or CONFLICT_RULE["golden"].match(p) or (
                p in golden_owned and not edited_by_image(p, golden_owned[p], old_status, new_status)):
            continue
        if p in ACCOUNTS:
            was, now = images["old"].get(p), images["new"].get(p)
            # An image with no copy of the file keeps the other side's entries; an empty merge drops them.
            was, now = (now if was is None else was) or "", (was if now is None else now) or ""
            text, reasons = merge_accounts(p, was, now, read(prefix + p))
            if text is not None:
                out = os.path.join(m, "accounts" + p)
                os.makedirs(os.path.dirname(out), mode=0o700, exist_ok=True)
                with os.fdopen(os.open(out, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w",
                               encoding="utf-8", errors="surrogateescape") as f:
                    f.write(text)
                accounts_merged.append(p)
                continue
            conflicts.append("%s (%s)" % (p, ", ".join(reasons)))
            continue
        conflicts.append(p)

    # A taken tree overrides the per-file rules: every path of it the golden has is the golden's,
    # those of today's tree included, and today's others are whited out.
    old_trees, new_trees, extra, forced = by_tree(old), by_tree(new), set(), set()

    def deciding(tree):
        return {p: e for p, e in tree.items() if triggers(p, e.split("|")[3])}

    for t in sorted(set(trees) | set(old_trees)):
        mine, today = trees.get(t, {}), set(new_trees.get(t, {}))
        if deciding(mine) != deciding(old_trees.get(t, {})):
            taken.append(t)
            forced |= set(mine) | (today & set(kinds))
            extra |= today - set(kinds)
    changed += sorted(forced - set(changed))
    conflicts = [c for c in conflicts if c not in forced]
    dropped = [p for p in dropped if p not in forced]

    def under(p, test):
        d = os.path.dirname(p)
        while d != "/":
            if test(d):
                return True
            d = os.path.dirname(d)
        return False

    gone = {p for p in old if p not in kinds and p in new and p not in skip and not under(p, skip.__contains__)
            and not CONFLICT_RULE["image"].match(p) and not today_file(p)} | extra
    gone = {p for p in gone if not (os.path.dirname(p) == "/usr/local/bin" and any(
        into_bundle(p, image.get(p, "|||").split("|")[3]) for image in (old, new)))}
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
    with open(os.path.join(m, "accounts.expected"), "w", encoding="utf-8", errors="surrogateescape") as out:
        for kind, p in (("user", "/etc/passwd"), ("group", "/etc/group")):
            old_entries, box_entries = entries(images["old"].get(p, "")), entries(read(prefix + p))
            for name, line in box_entries.items():
                fields = line.split(":")
                if old_entries.get(name) != line and len(fields) > 2:
                    out.write("%s %s %s\n" % (kind, name, fields[2]))
    with open(os.path.join(m, "whiteouts.list"), "wb") as out:
        for p in whiteouts:
            out.write(os.fsencode(p) + b"\0")
    report = {"upperPaths": len(listed), "whiteouts": len(whiteouts),
              "conflicts": sorted(conflicts), "accountsMerged": sorted(accounts_merged),
              "goldenTrees": taken,
              "statusFromGolden": len(golden),
              "packagesFromToday": sorted("%s:%s" % k for k in from_today),
              "droppedWithImage": len(dropped),
              "bundleLinks": sorted(bundle_links), "sockets": sorted(sockets),
              "notCopied": sorted(p for p in (SKIP - ELSEWHERE) | set(IMAGE_OWNED) if os.path.lexists(prefix + p))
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
    elif cmd == "lists":
        prefix = "" if root.rstrip("/") == "" else root.rstrip("/")
        with open(sys.argv[3], "w", encoding="utf-8", errors="surrogateescape") as out:
            out.write("".join("%s\t%s\n" % (stem, p) for stem, paths in lists(prefix) for p in paths))
    elif cmd == "accounts":
        prefix = "" if root.rstrip("/") == "" else root.rstrip("/")
        with os.fdopen(os.open(sys.argv[3], os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as out:
            json.dump({p: read(prefix + p) for p in ACCOUNTS if os.path.exists(prefix + p)}, out)
    elif cmd == "tree":
        tree(root, set(sys.argv[3:]))
    elif cmd == "upper":
        with open(sys.argv[3], "rb") as f:
            digest(root, [os.fsdecode(p) for p in f.read().split(b"\0") if p])
    if UNREADABLE:
        sys.exit("%d paths unreadable, first: %s" % (len(UNREADABLE), "; ".join(UNREADABLE[:5])))
