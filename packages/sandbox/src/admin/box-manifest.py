#!/usr/bin/env python3
"""Writes a lossless manifest of a box's root filesystem and the git state of its repositories.

    box-manifest.py <out-prefix>

<out-prefix>.tsv: one line per path on the root filesystem (other mounts skipped):
type, mode, uid, gid, size, nlink, mtime (files and symlinks), xattrs digest,
content sha256 (regular files), hardlink group, symlink target, path.
<out-prefix>.git.json: per repository HEAD, status, stash, untracked files with sha256.
<out-prefix>.summary.json: counts and bytes.
"""
import hashlib, json, os, stat, subprocess, sys

SKIP = {"/mnt/xfer", "/opt/agents", "/lost+found"}
out = sys.argv[1]
GIT_ONLY = len(sys.argv) > 2 and sys.argv[2] == "--git-only"
root_dev = os.lstat("/").st_dev
inodes = {}
files = dirs = links = others = 0
total = 0


def xattr_digest(path):
    try:
        names = sorted(os.listxattr(path, follow_symlinks=False))
    except OSError:
        return "-"
    if not names:
        return "-"
    h = hashlib.sha256()
    for name in names:
        try:
            value = os.getxattr(path, name, follow_symlinks=False)
        except OSError:
            value = b"?"
        h.update(name.encode() + b"\0" + value + b"\0")
    return h.hexdigest()[:16]


def content(path):
    h = hashlib.sha256()
    with open(path, "rb", buffering=0) as f:
        while True:
            chunk = f.read(4 << 20)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


rows = []
stack = [] if GIT_ONLY else ["/"]
while stack:
    d = stack.pop()
    try:
        entries = list(os.scandir(d))
    except OSError as e:
        rows.append(f"E\t-\t-\t-\t-\t-\t-\t-\t-\t-\t{e.strerror}\t{d}")
        continue
    for e in entries:
        p = e.path
        if p in SKIP:
            continue
        st = os.lstat(p)
        if st.st_dev != root_dev:
            continue
        mode = st.st_mode
        kind = {stat.S_IFDIR: "d", stat.S_IFREG: "f", stat.S_IFLNK: "l", stat.S_IFCHR: "c",
                stat.S_IFBLK: "b", stat.S_IFIFO: "p", stat.S_IFSOCK: "s"}.get(stat.S_IFMT(mode), "?")
        if kind == "s":
            continue
        size = st.st_size if kind == "f" else 0
        mtime = str(st.st_mtime_ns // 1_000_000_000) if kind in "fl" else "-"
        sha = target = group = "-"
        if kind == "f":
            files += 1
            total += size
            if st.st_nlink > 1:
                inodes.setdefault(st.st_ino, []).append(p)
                group = f"@{st.st_ino}"
            sha = content(p)
        elif kind == "d":
            dirs += 1
            stack.append(p)
        elif kind == "l":
            links += 1
            target = os.readlink(p)
        else:
            others += 1
            if kind in "cb":
                target = f"{os.major(st.st_rdev)}:{os.minor(st.st_rdev)}"
        rows.append("\t".join([kind, oct(stat.S_IMODE(mode)), str(st.st_uid), str(st.st_gid), str(size),
                               str(st.st_nlink) if kind == "f" else "-", mtime, xattr_digest(p), sha, group, target, p]))

first = {f"@{ino}": min(paths) for ino, paths in inodes.items()}
rows = ["\t".join(first.get(c, c) if i == 9 else c for i, c in enumerate(r.split("\t"))) for r in rows]
rows.sort(key=lambda r: r.rsplit("\t", 1)[1])
if not GIT_ONLY:
  with open(out + ".tsv", "w") as f:
    f.write("\n".join(rows) + "\n")

repos = []
for base in ("/workspace", "/home", "/root"):
    for dirpath, dirnames, _ in os.walk(base):
        if dirpath.count(os.sep) - base.count(os.sep) > 4:
            dirnames[:] = []
            continue
        if ".git" in dirnames:
            repos.append(dirpath)
        dirnames[:] = [d for d in dirnames if d not in (".git", "node_modules")]


def git(repo, *args):
    r = subprocess.run(["git", "-c", "safe.directory=*", "-C", repo, *args], capture_output=True, text=True,
                       env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})
    return r.stdout.strip() if r.returncode == 0 else f"ERROR {r.returncode}: {r.stderr.strip()[:200]}"


state = {}
for repo in sorted(repos):
    untracked = [u for u in git(repo, "ls-files", "-o", "--exclude-standard", "-z").split("\0") if u]
    state[repo] = {
        "head": git(repo, "rev-parse", "HEAD"),
        "branch": git(repo, "symbolic-ref", "-q", "--short", "HEAD"),
        "status": git(repo, "status", "--porcelain=v1", "-uall"),
        "stash": git(repo, "stash", "list", "--format=%H %gs"),
        "untracked": {u: content(os.path.join(repo, u)) if os.path.isfile(os.path.join(repo, u)) else "-" for u in untracked[:5000]},
    }
with open(out + ".git.json", "w") as f:
    json.dump(state, f, indent=1, sort_keys=True)
with open(out + ".summary.json", "w") as f:
    json.dump({"files": files, "dirs": dirs, "symlinks": links, "other": others, "bytes": total, "repos": len(repos)}, f)
print(json.dumps({"files": files, "dirs": dirs, "symlinks": links, "other": others, "bytes": total, "repos": len(repos)}))
