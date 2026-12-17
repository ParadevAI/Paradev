import { afterAll, expect, test } from "bun:test";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const ROOTDIFF = join(import.meta.dir, "on-box", "rootdiff.py");
const dir = fs.mkdtempSync(join(tmpdir(), "rootdiff-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/** `packages` is "name[=version] ...", each an installed amd64 package, version 1 by default. */
const status = (packages: string) =>
	packages
		.split(" ")
		.map((spec) => {
			const [name, version = "1"] = spec.split("=");
			return `Package: ${name}\nStatus: install ok installed\nArchitecture: amd64\nVersion: ${version}\n\n`;
		})
		.join("");

const sha256 = (content: string) =>
	new Bun.CryptoHasher("sha256").update(content).digest("hex");

/** `files` is "path=content path=content ...". */
function write(root: string, files: string) {
	for (const [path, content] of files.split(" ").map((f) => f.split("="))) {
		fs.mkdirSync(dirname(join(root, path ?? "")), { recursive: true });
		fs.writeFileSync(join(root, path ?? ""), content ?? "");
	}
}
function writeStatus(root: string, packages: string) {
	fs.mkdirSync(join(root, "var/lib/dpkg"), { recursive: true });
	fs.writeFileSync(join(root, "var/lib/dpkg/status"), status(packages));
}

function rootdiff(...args: string[]) {
	const done = Bun.spawnSync(["python3", "-I", ROOTDIFF, ...args]);
	if (done.exitCode !== 0) throw new Error(done.stderr.toString());
}

/** The golden's image, today's image, a golden on the old one, and the work dir, as a box has them. */
function fixture(
	name: string,
	golden: (root: string) => void,
	oldImageOnly: (root: string) => void = () => {},
	todayOnly: (root: string) => void = () => {},
) {
	const [image, today, box, m] = ["image", "today", "box", "m"].map((part) =>
		join(dir, name, part),
	) as [string, string, string, string];
	write(
		image,
		"usr/bin/tool=v1 etc/conf=c1 usr/lib/x/a.so=a usr/lib/x/b.so=b opt/kit/inner=i var/log/apt/history.log=h1 etc/ld.so.cache=l1 var/cache/debconf/config.dat=d1",
	);
	writeStatus(image, "base libc zlib");
	fs.cpSync(image, today, { recursive: true, verbatimSymlinks: true });
	write(
		today,
		"usr/bin/tool=v2 etc/conf=c2 var/log/apt/history.log=h2 etc/ld.so.cache=l2 var/cache/debconf/config.dat=d2",
	);
	writeStatus(today, "base=2 libc zlib new");
	todayOnly(today);
	oldImageOnly(image);
	fs.cpSync(image, box, { recursive: true, verbatimSymlinks: true });
	golden(box);
	fs.mkdirSync(m);
	rootdiff("manifest", image, join(m, "b_old.tsv"));
	rootdiff("manifest", today, join(m, "b_new.tsv"));
	fs.cpSync(join(image, "var/lib/dpkg/status"), join(m, "status.b_old"));
	fs.cpSync(join(today, "var/lib/dpkg/status"), join(m, "status.b_new"));
	rootdiff("accounts", image, join(m, "accounts.b_old.json"));
	rootdiff("accounts", today, join(m, "accounts.b_new.json"));
	rootdiff("lists", today, join(m, "lists.b_new"));
	rootdiff("diff", box, m);
	const list = (file: string) =>
		fs
			.readFileSync(join(m, file), "utf8")
			.split("\0")
			.filter(Boolean)
			.sort()
			.join(" ");
	return {
		upper: list("upper.list"),
		whiteouts: list("whiteouts.list"),
		report: JSON.parse(fs.readFileSync(join(m, "diff.json"), "utf8")),
		statusMerged: join(m, "status.merged"),
		dropped: fs.readFileSync(join(m, "dropped.list"), "utf8"),
		expected: fs.readFileSync(join(m, "packages.expected"), "utf8"),
		accounts: fs.readFileSync(join(m, "accounts.expected"), "utf8"),
		mode: (path: string) => fs.statSync(join(m, "accounts", path)).mode & 0o777,
		merged: (path: string) =>
			fs.existsSync(join(m, "accounts", path))
				? fs.readFileSync(join(m, "accounts", path), "utf8")
				: null,
	};
}

test("the upper holds what the golden changed, whiteouts what it removed, none under a directory it replaced with a link, and the conflict rule decides logs, caches and derived files", () => {
	const { upper, whiteouts, report } = fixture("changed", (box) => {
		write(box, "usr/bin/tool=golden usr/local/bin/mine=m");
		fs.rmSync(join(box, "usr/lib/x/b.so"));
		fs.rmSync(join(box, "opt/kit"), { recursive: true });
		fs.symlinkSync("/srv/kit", join(box, "opt/kit"));
		write(
			box,
			"var/log/apt/history.log=hg var/lib/dpkg/status-old=old etc/ld.so.cache=lg",
		);
	});
	expect(upper).toBe(
		"etc etc/ld.so.cache opt opt/kit usr usr/bin usr/bin/tool usr/lib usr/lib/x usr/local usr/local/bin usr/local/bin/mine",
	);
	expect(whiteouts).toBe("/usr/lib/x/b.so");
	expect(report.conflicts).toEqual(["/usr/bin/tool"]);
});

test("a link the old image had into a tree the bundle fills stays out of the upper, so the CLI link of the golden's bundle cannot dangle; a link the user made there is copied", () => {
	const links = (root: string, version: string) => {
		fs.mkdirSync(join(root, "usr/local/bin"), { recursive: true });
		fs.symlinkSync(
			`/usr/local/share/superset/media/superset-${version}`,
			join(root, "usr/local/bin/superset"),
		);
		fs.symlinkSync("/opt/agents/claude", join(root, "usr/local/bin/claude"));
	};
	const { upper, dropped } = fixture(
		"bundle-link",
		(box) => {
			for (const name of ["superset", "claude"])
				fs.rmSync(join(box, "usr/local/bin", name));
			fs.mkdirSync(join(box, "usr/local/bin"), { recursive: true });
			fs.symlinkSync(
				"/usr/local/share/superset/media/superset-2.0.13",
				join(box, "usr/local/bin/superset"),
			);
			fs.symlinkSync(
				"../../../opt/agents/claude",
				join(box, "usr/local/bin/claude"),
			);
			fs.symlinkSync("/home/ubuntu/bin/mine", join(box, "usr/local/bin/mine"));
			fs.symlinkSync("/opt/agents/codex", join(box, "usr/local/bin/codex"));
		},
		(image) => links(image, "2.0.15"),
	);
	expect(upper).toBe(
		"usr usr/local usr/local/bin usr/local/bin/codex usr/local/bin/mine",
	);
	expect(dropped).toBe("/usr/local/bin/claude\n/usr/local/bin/superset\n");
});

test("missing bin links owned by the bundle in either image never become whiteouts, but user deletions still do", () => {
	const links = (root: string, today: boolean) => {
		fs.mkdirSync(join(root, "usr/local/bin"), { recursive: true });
		for (const [name, target] of Object.entries({
			agy: `/opt/agents/agy/${today ? "new" : "old"}/antigravity`,
			claude: today ? "/opt/agents/claude/new/claude" : "/srv/claude",
			codex: today ? "/srv/codex" : "../../../opt/codex/codex",
			mine: "/home/ubuntu/bin/mine",
			neighbor: "/opt/agents-extra/tool",
		})) {
			fs.symlinkSync(target, join(root, "usr/local/bin", name));
		}
	};
	const { upper, whiteouts, report } = fixture(
		"missing-bundle-links",
		(box) => {
			for (const name of ["agy", "claude", "codex", "mine", "neighbor"])
				fs.unlinkSync(join(box, "usr/local/bin", name));
		},
		(image) => links(image, false),
		(today) => links(today, true),
	);
	expect(whiteouts).toBe("/usr/local/bin/mine /usr/local/bin/neighbor");
	expect(upper).toBe("usr usr/local usr/local/bin");
	expect(report).toMatchObject({
		whiteouts: 2,
		bundleLinks: [],
		conflicts: [],
	});
});

test("under /var/log and /var/cache the golden's new directories are kept and its files are not, and debconf follows the golden", () => {
	const { upper, report } = fixture("logs", (box) => {
		write(
			box,
			"var/log/nginx/access.log=a var/cache/apt/pkgcache.bin=p var/cache/debconf/config.dat=dg",
		);
	});
	expect(upper).toBe(
		"var var/cache var/cache/apt var/cache/debconf var/cache/debconf/config.dat var/log var/log/nginx",
	);
	expect(report.conflicts).toEqual([]);
});

test("each package follows the golden when it changed or removed it, else today's image", () => {
	const { report, statusMerged, expected } = fixture("packages", (box) => {
		writeStatus(box, "base libc=9 cowsay");
	});
	expect(report.statusFromGolden).toBe(3);
	expect(fs.readFileSync(statusMerged, "utf8")).toBe(
		status("base=2 new cowsay libc=9"),
	);
	expect(expected).toBe(
		"base:amd64=2\ncowsay:amd64=1\nlibc:amd64=9\nnew:amd64=1\n",
	);
});

test("a golden that changed no package leaves the package database to today's image", () => {
	const { upper, whiteouts, report, statusMerged, expected } = fixture(
		"unchanged",
		() => {},
	);
	expect(upper + whiteouts).toBe("");
	expect(report).toMatchObject({ conflicts: [], statusFromGolden: 0 });
	expect(fs.existsSync(statusMerged)).toBe(false);
	expect(expected).toBe(
		"base:amd64=2\nlibc:amd64=1\nnew:amd64=1\nzlib:amd64=1\n",
	);
});

test("tree differs when only a mode or the content changes, not the size", () => {
	const top = join(dir, "tree");
	write(top, "a/b=one c=two");
	const tree = () =>
		Bun.spawnSync(["python3", "-I", ROOTDIFF, "tree", top]).stdout.toString();
	const first = tree();
	fs.chmodSync(join(top, "c"), 0o600);
	const moded = tree();
	write(top, "c=owt");
	expect(new Set([first, moded, tree()]).size).toBe(3);
	expect(first.split(" ").slice(0, 2)).toEqual(["3", "6"]);
});

test("tree leaves out the paths it is told to skip and what is under them", () => {
	const a = join(dir, "skip-a");
	const b = join(dir, "skip-b");
	write(a, "x=1 host/log=2");
	write(b, "x=1");
	const tree = (top: string, ...skip: string[]) =>
		Bun.spawnSync([
			"python3",
			"-I",
			ROOTDIFF,
			"tree",
			top,
			...skip,
		]).stdout.toString();
	expect(tree(a)).not.toBe(tree(b));
	expect(tree(a, join(a, "host"))).toBe(tree(b));
});

const run = (...args: string[]) =>
	Bun.spawnSync(["python3", "-I", ROOTDIFF, ...args]);

test("tree leaves sockets out and counts them, since tar does not copy them", () => {
	const top = join(dir, "sockets");
	write(top, "a=1");
	const before = run("tree", top).stdout.toString();
	Bun.spawnSync([
		"python3",
		"-c",
		`import socket; socket.socket(socket.AF_UNIX).bind(${JSON.stringify(join(top, "s.sock"))})`,
	]);
	const after = run("tree", top).stdout.toString();
	expect(after.split(" ").slice(0, 3)).toEqual(before.split(" ").slice(0, 3));
	expect(after.trim().endsWith("skipped=1")).toBe(true);
});

test.skipIf(process.getuid?.() === 0)(
	"an unreadable directory fails the walk instead of dropping its subtree",
	() => {
		const top = join(dir, "unreadable");
		write(top, "locked/a=1");
		fs.chmodSync(join(top, "locked"), 0o000);
		try {
			const done = run("tree", top);
			expect(done.exitCode).not.toBe(0);
			expect(done.stderr.toString()).toContain("1 paths unreadable");
		} finally {
			fs.chmodSync(join(top, "locked"), 0o755);
		}
	},
);

test("upper differs when only an xattr differs", () => {
	const a = join(dir, "upper-a");
	const b = join(dir, "upper-b");
	write(a, "etc/x=1");
	write(b, "etc/x=1");
	const list = join(dir, "upper.list");
	fs.writeFileSync(list, "etc\0etc/x\0");
	expect(run("upper", a, list).stdout.toString()).toBe(
		run("upper", b, list).stdout.toString(),
	);
	Bun.spawnSync([
		"python3",
		"-c",
		`import os; os.setxattr(${JSON.stringify(join(b, "etc/x"))}, "user.acl", b"1")`,
	]);
	expect(run("upper", a, list).stdout.toString()).not.toBe(
		run("upper", b, list).stdout.toString(),
	);
});

test("a package the old image had at one version, the golden at another and today's image not at all keeps the golden's info files, and its derived files follow the golden", () => {
	const info = "var/lib/dpkg/info/google-chrome-stable";
	const { upper, report } = fixture(
		"chrome",
		(box) => {
			writeStatus(box, "base libc zlib google-chrome-stable=A");
			write(box, `${info}.md5sums=sumsA etc/mailcap=golden`);
		},
		(image) => {
			writeStatus(image, "base libc zlib google-chrome-stable=B");
			write(image, `${info}.list=files ${info}.md5sums=sumsB etc/mailcap=old`);
		},
	);
	expect(upper.split(" ")).toEqual(
		expect.arrayContaining([`${info}.list`, `${info}.md5sums`, "etc/mailcap"]),
	);
	expect(report.conflicts).toEqual([]);
});

test("a file the golden kept from the old image that today's image dropped is listed, so the checks do not ask for it", () => {
	const { upper, dropped, report } = fixture(
		"dropped",
		() => {},
		(image) => write(image, "usr/local/bin/superset-logship=old"),
	);
	expect(upper).toBe("");
	expect(dropped).toBe("/usr/local/bin/superset-logship\n");
	expect(report.droppedWithImage).toBe(1);
});

test("when today's image has the package at a newer third version, its info files follow today's package instead of conflicting", () => {
	const info = "var/lib/dpkg/info/google-chrome-stable";
	const { upper, report } = fixture(
		"chrome-today",
		(box) => {
			writeStatus(box, "base libc zlib google-chrome-stable=A");
			write(box, `${info}.md5sums=sumsA`);
		},
		(image) => {
			writeStatus(image, "base libc zlib google-chrome-stable=B");
			write(image, `${info}.list=files ${info}.md5sums=sumsB`);
			const today = join(dirname(image), "today");
			writeStatus(today, "base=2 libc zlib new google-chrome-stable=C");
			write(today, `${info}.list=files ${info}.md5sums=sumsC`);
		},
	);
	expect(upper).not.toContain(info);
	expect(report.packagesFromToday).toEqual(["google-chrome-stable:amd64"]);
	expect(report.conflicts).toEqual([]);
});

test("a socket in the root is left out of the upper and listed, so the copy side never looks for it", () => {
	const { upper, report } = fixture("root-socket", (box) => {
		fs.mkdirSync(join(box, "root/.gnupg"), { recursive: true });
		Bun.spawnSync([
			"python3",
			"-c",
			`import socket; socket.socket(socket.AF_UNIX).bind(${JSON.stringify(join(box, "root/.gnupg/S.gpg-agent"))})`,
		]);
	});
	expect(upper).toBe("root root/.gnupg");
	expect(report.sockets).toEqual(["/root/.gnupg/S.gpg-agent"]);
});

test("a tool with a sidecar that today's image does not ship is copied and conflicts, not dropped", () => {
	const tool = "usr/local/bin/superset-retired";
	const { upper, report, dropped } = fixture(
		"bundle-file-retired",
		(box) => write(box, `${tool}=spike ${tool}.hash=hs`),
		(image) => write(image, `${tool}=old ${tool}.hash=ho`),
	);
	expect(upper.split(" ")).toEqual(
		expect.arrayContaining([tool, `${tool}.hash`]),
	);
	expect(report.conflicts).toEqual([`/${tool}`, `/${tool}.hash`]);
	expect(dropped).toBe("");
});

test("a user file with its own .hash, and a lone .hash, are copied", () => {
	const { upper, dropped } = fixture("user-hash", (box) =>
		write(
			box,
			"root/data/model.bin=m root/data/model.bin.hash=h etc/myapp/cfg=c etc/myapp/cfg.hash=h usr/local/bin/mytool=t usr/local/bin/mytool.hash=h srv/app/lone.hash=h",
		),
	);
	expect(upper.split(" ")).toEqual(
		expect.arrayContaining([
			"root/data/model.bin",
			"root/data/model.bin.hash",
			"etc/myapp/cfg",
			"etc/myapp/cfg.hash",
			"usr/local/bin/mytool",
			"usr/local/bin/mytool.hash",
			"srv/app/lone.hash",
		]),
	);
	expect(dropped).toBe("");
});

test("a link into a bundle tree where the old image had a file is the user's change and is copied", () => {
	const { upper, dropped } = fixture("file-to-link", (box) => {
		fs.rmSync(join(box, "usr/bin/tool"));
		fs.symlinkSync("/opt/agents/tool", join(box, "usr/bin/tool"));
	});
	expect(upper).toBe("usr usr/bin usr/bin/tool");
	expect(dropped).toBe("");
});

test("a file the bundle installed after the old image was baked follows today's image; a file with no sidecar still conflicts", () => {
	const tool = "usr/local/bin/superset-overlay-root";
	const { upper, report } = fixture(
		"bundle-file-new",
		(box) =>
			write(
				box,
				`${tool}=bundleA ${tool}.hash=${sha256("bundleA")} usr/local/bin/plain=mine`,
			),
		(image) =>
			write(
				join(dirname(image), "today"),
				`${tool}=bundleB ${tool}.hash=${sha256("bundleB")} usr/local/bin/plain=today`,
			),
	);
	expect(upper).toBe("usr usr/local usr/local/bin usr/local/bin/plain");
	expect(report.conflicts).toEqual(["/usr/local/bin/plain"]);
});

test("a bundle link the old image never had follows today's image when today's image has it; a user link today's image lacks is copied", () => {
	const { upper, report, dropped } = fixture(
		"agent-links",
		(box) => {
			fs.mkdirSync(join(box, "usr/local/bin"), { recursive: true });
			fs.symlinkSync(
				"/opt/agents/opencode-1.0.0/opencode",
				join(box, "usr/local/bin/opencode"),
			);
			fs.symlinkSync("/opt/agents/mine/cli", join(box, "usr/local/bin/mycli"));
		},
		(image) => {
			const today = join(dirname(image), "today");
			fs.mkdirSync(join(today, "usr/local/bin"), { recursive: true });
			fs.symlinkSync(
				"/opt/agents/opencode-1.19.5/opencode",
				join(today, "usr/local/bin/opencode"),
			);
		},
	);
	expect(upper).toBe("usr usr/local usr/local/bin usr/local/bin/mycli");
	expect(report.conflicts).toEqual([]);
	expect(dropped).toBe("/usr/local/bin/opencode\n");
});

test("an edited bundle tool is copied and its .hash left to the image, so the drive wake keeps the edit; an unedited one follows the image", () => {
	const daemon = "etc/docker/daemon.json";
	const guard = "usr/local/bin/superset-memguard";
	const both = (root: string, content: string) =>
		write(
			root,
			`${daemon}=${content} ${daemon}.hash=${sha256(content)} ${guard}=${content} ${guard}.hash=${sha256(content)}`,
		);
	const { upper, report, dropped } = fixture(
		"edited-tool",
		(box) =>
			write(
				box,
				`${daemon}=mirrors ${guard}=bundleA ${guard}.hash=${sha256("bundleA")}`,
			),
		(image) => {
			both(image, "old");
			both(join(dirname(image), "today"), "today");
		},
	);
	expect(upper.split(" ")).toContain(daemon);
	expect(upper.split(" ")).not.toContain(`${daemon}.hash`);
	expect(upper).not.toContain(guard);
	expect(report.conflicts).toEqual([`/${daemon}`]);
	expect(dropped).not.toContain(daemon);
	const lower = fs.readFileSync(
		join(dir, "edited-tool", "today", `${daemon}.hash`),
		"utf8",
	);
	expect(lower).toBe(sha256("today"));
});

test("a bundle tool whose sidecar is gone from the box counts as edited and is copied, never dropped", () => {
	const daemon = "etc/docker/daemon.json";
	const { upper, dropped } = fixture(
		"no-sidecar",
		(box) => {
			write(box, `${daemon}=mirrors`);
			fs.rmSync(join(box, `${daemon}.hash`));
		},
		(image) => {
			write(image, `${daemon}=old ${daemon}.hash=${sha256("old")}`);
			write(
				join(dirname(image), "today"),
				`${daemon}=today ${daemon}.hash=${sha256("today")}`,
			);
		},
	);
	expect(upper.split(" ")).toContain(daemon);
	expect(dropped).not.toContain(daemon);
});

test("codex and pdev linked into /opt/codex and /opt/pdev by a bundle before the agents drive follow today's image, and those trees are not copied", () => {
	const agent = (root: string, name: string, dir: string, bin: string) => {
		fs.mkdirSync(join(root, dir, dirname(bin)), { recursive: true });
		fs.writeFileSync(join(root, dir, bin), name);
		fs.mkdirSync(join(root, "usr/local/bin"), { recursive: true });
		fs.rmSync(join(root, "usr/local/bin", name), { force: true });
		fs.symlinkSync(`/${dir}/${bin}`, join(root, "usr/local/bin", name));
	};
	const { upper, report, dropped } = fixture(
		"old-agent-trees",
		(box) => {
			agent(box, "codex", "opt/codex/sha2", "bin/codex");
			agent(box, "pdev", "opt/pdev/sha2", "pdev/pdev");
		},
		(image) => {
			agent(image, "codex", "opt/codex/sha1", "bin/codex");
			agent(image, "pdev", "opt/pdev/sha1", "pdev/pdev");
			const today = join(dirname(image), "today");
			agent(today, "codex", "opt/agents/codex/sha3", "bin/codex");
			agent(today, "pdev", "opt/agents/pdev/sha3", "pdev/pdev");
		},
	);
	expect(upper).toBe("");
	expect(report.conflicts).toEqual([]);
	expect(dropped).toBe("/usr/local/bin/codex\n/usr/local/bin/pdev\n");
});

const lines = (...entries: string[]) => entries.map((e) => `${e}\n`).join("");
/** passwd, group and shadow of an image, "name:uid" each, shadow's lastchg set to `day`. */
function writeAccounts(root: string, users: string, day: string) {
	const each = users.split(" ").map((u) => u.split(":") as [string, string]);
	fs.mkdirSync(join(root, "etc"), { recursive: true });
	fs.writeFileSync(
		join(root, "etc/passwd"),
		lines(...each.map(([n, id]) => `${n}:x:${id}:${id}::/home/${n}:/bin/sh`)),
	);
	fs.writeFileSync(
		join(root, "etc/group"),
		lines(...each.map(([n, id]) => `${n}:x:${id}:`)),
	);
	fs.writeFileSync(
		join(root, "etc/shadow"),
		lines(...each.map(([n]) => `${n}:*:${day}:0:99999:7:::`)),
	);
}

test("a system user a package added in the golden carries over beside today's own users; a lastchg-only difference is not a conflict", () => {
	const { report, merged, mode, accounts } = fixture(
		"accounts",
		(box) => writeAccounts(box, "root:0 ubuntu:1000 postgres:113", "20400"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "20300"),
		(today) => writeAccounts(today, "root:0 ubuntu:1000 newsvc:120", "20500"),
	);
	expect(report).toMatchObject({
		conflicts: [],
		accountsMerged: ["/etc/group", "/etc/passwd", "/etc/shadow"],
	});
	expect(merged("etc/shadow")).toBe(
		lines(
			"root:*:20500:0:99999:7:::",
			"ubuntu:*:20500:0:99999:7:::",
			"newsvc:*:20500:0:99999:7:::",
			"postgres:*:20400:0:99999:7:::",
		),
	);
	expect(merged("etc/passwd")).toBe(
		lines(
			"root:x:0:0::/home/root:/bin/sh",
			"ubuntu:x:1000:1000::/home/ubuntu:/bin/sh",
			"newsvc:x:120:120::/home/newsvc:/bin/sh",
			"postgres:x:113:113::/home/postgres:/bin/sh",
		),
	);
	expect(accounts).toBe("user postgres 113\ngroup postgres 113\n");
	expect([mode("etc"), mode("etc/shadow")]).toEqual([0o700, 0o600]);
});

test("an id the golden and today's image gave to different users, or one user both changed, stays a conflict", () => {
	const clash = fixture(
		"accounts-id",
		(box) => writeAccounts(box, "root:0 postgres:120", "20300"),
		(image) => writeAccounts(image, "root:0", "20300"),
		(today) => writeAccounts(today, "root:0 newsvc:120", "20300"),
	);
	expect(clash.report.conflicts).toEqual([
		"/etc/group (id 120 is newsvc and postgres)",
		"/etc/passwd (id 120 is newsvc and postgres)",
	]);
	expect(clash.merged("etc/passwd")).toBeNull();

	const both = fixture(
		"accounts-both",
		(box) => writeAccounts(box, "root:0 ubuntu:1001", "20300"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "20300"),
		(today) => writeAccounts(today, "root:0 ubuntu:1002", "20300"),
	);
	expect(both.report.conflicts).toEqual([
		"/etc/group (ubuntu)",
		"/etc/passwd (ubuntu)",
	]);
});

const NM = "usr/local/lib/node_modules";
const link = (root: string, path: string, target: string) => {
	fs.mkdirSync(dirname(join(root, path)), { recursive: true });
	fs.rmSync(join(root, path), { force: true });
	fs.symlinkSync(target, join(root, path));
};

test("a global npm package the golden changed is taken whole, with its links, and today's extra files are whited out", () => {
	const { upper, whiteouts, report } = fixture(
		"tree-package",
		(box) => write(box, `${NM}/pyright/a=golden`),
		(image) => {
			write(image, `${NM}/pyright/a=1 ${NM}/pyright/b=1`);
			link(image, "usr/local/bin/pyright", "../lib/node_modules/pyright/a");
		},
		(today) => {
			write(today, `${NM}/pyright/a=2 ${NM}/pyright/b=2 ${NM}/pyright/c=2`);
			link(today, "usr/local/bin/pyright", "../lib/node_modules/pyright/a");
		},
	);
	expect(report.conflicts).toEqual([]);
	expect(report.goldenTrees).toEqual(["/usr/local/lib/node_modules/pyright"]);
	expect(upper).toContain(`${NM}/pyright/a ${NM}/pyright/b`);
	expect(upper).toContain("usr/local/bin/pyright");
	expect(whiteouts).toContain(`${NM}/pyright/c`);
});

test("a file the golden keeps where today's image links into a taken tree is copied, not whited out", () => {
	const { upper, whiteouts, report } = fixture(
		"tree-own-link",
		(box) => {
			write(box, `${NM}/pyright/a=golden`);
			fs.rmSync(join(box, "usr/local/bin/pyright"));
			write(box, "usr/local/bin/pyright=mine");
		},
		(image) => {
			write(image, `${NM}/pyright/a=1`);
			link(image, "usr/local/bin/pyright", "../lib/node_modules/pyright/a");
		},
		(today) => {
			write(today, `${NM}/pyright/a=2`);
			link(today, "usr/local/bin/pyright", "../lib/node_modules/pyright/a");
		},
	);
	expect(report.goldenTrees).toEqual(["/usr/local/lib/node_modules/pyright"]);
	expect(upper).toContain("usr/local/bin/pyright");
	expect(whiteouts).not.toContain("usr/local/bin/pyright");
});

/** A node release unpacked into /usr/local at `v`, as the image's base does. */
function nodeRelease(root: string, v: string) {
	write(
		root,
		[
			`usr/local/bin/node=${v}`,
			`usr/local/include/node/a.h=${v}`,
			`${NM}/npm/a=${v}`,
			`${NM}/corepack/a=${v}`,
			`usr/local/CHANGELOG.md=${v}`,
			`usr/local/LICENSE=${v}`,
			`usr/local/README.md=${v}`,
			`usr/local/share/man/man1/node.1=${v}`,
		].join(" "),
	);
	link(root, "usr/local/bin/npm", "../lib/node_modules/npm/a");
}

test("node's release in /usr/local, its release files and man page included, is taken from the golden as one unit", () => {
	const { upper, whiteouts, report } = fixture(
		"node-release",
		(box) => nodeRelease(box, "golden"),
		(image) => nodeRelease(image, "old"),
		(today) => {
			nodeRelease(today, "today");
			write(today, "usr/local/include/node/b.h=today");
		},
	);
	expect(report.conflicts).toEqual([]);
	expect(report.goldenTrees).toEqual(["node"]);
	for (const p of [
		"usr/local/bin/node",
		"usr/local/bin/npm",
		"usr/local/include/node/a.h",
		`${NM}/npm/a`,
		`${NM}/corepack/a`,
		"usr/local/CHANGELOG.md",
		"usr/local/LICENSE",
		"usr/local/README.md",
		"usr/local/share/man/man1/node.1",
	])
		expect(upper.split(" ")).toContain(p);
	expect(whiteouts).toContain("usr/local/include/node/b.h");
});

test("a golden /usr/local/bin/node that links elsewhere takes the whole node unit instead of holding", () => {
	const { upper, report } = fixture(
		"node-link",
		(box) =>
			link(box, "usr/local/bin/node", "/opt/nvm/versions/node/v20/bin/node"),
		(image) => nodeRelease(image, "old"),
		(today) => nodeRelease(today, "today"),
	);
	expect(report.conflicts).toEqual([]);
	expect(report.goldenTrees).toEqual(["node"]);
	expect(upper.split(" ")).toEqual(
		expect.arrayContaining([
			"usr/local/bin/node",
			"usr/local/include/node/a.h",
			`${NM}/npm/a`,
			"usr/local/CHANGELOG.md",
		]),
	);
});

test("node's release files follow the node unit but never take it: a README the user wrote conflicts with today's upgraded node", () => {
	const { report } = fixture(
		"node-readme",
		(box) => write(box, "usr/local/README.md=mine"),
		(image) => nodeRelease(image, "old"),
		(today) => nodeRelease(today, "today"),
	);
	expect(report.goldenTrees).toEqual([]);
	expect(report.conflicts).toEqual(["/usr/local/README.md"]);
});

test("a taken tree takes the golden's entry for a path today's image links into it, so the link does not dangle", () => {
	const { upper, whiteouts, report } = fixture(
		"node-yarn",
		(box) => nodeRelease(box, "golden"),
		(image) => {
			nodeRelease(image, "old");
			link(image, "usr/local/bin/yarn", "/opt/yarn/bin/yarn");
		},
		(today) => {
			nodeRelease(today, "today");
			link(
				today,
				"usr/local/bin/yarn",
				"../lib/node_modules/corepack/dist/yarn.js",
			);
		},
	);
	expect(report.conflicts).toEqual([]);
	expect(report.goldenTrees).toEqual(["node"]);
	expect(upper.split(" ")).toContain("usr/local/bin/yarn");
	expect(whiteouts).not.toContain("usr/local/bin/yarn");
});

test("a link of a taken node unit stays checked: one today's image dropped is not listed as dropped", () => {
	const corepack = "usr/local/bin/corepack";
	const { upper, dropped, report } = fixture(
		"node-corepack",
		(box) => nodeRelease(box, "golden"),
		(image) => {
			nodeRelease(image, "old");
			link(image, corepack, "../lib/node_modules/corepack/dist/corepack.js");
		},
		(today) => nodeRelease(today, "today"),
	);
	expect(report.goldenTrees).toEqual(["node"]);
	expect(upper.split(" ")).toContain(corepack);
	expect(dropped).not.toContain(corepack);
});

test("a yarn link the golden moved from corepack to its own yarn tree takes the yarn tree, not the node unit", () => {
	const yarn = "usr/local/bin/yarn";
	const { upper, report } = fixture(
		"node-yarn-moved",
		(box) => {
			fs.rmSync(join(box, yarn));
			write(box, `${NM}/yarn/bin/yarn.js=golden`);
			link(box, yarn, "../lib/node_modules/yarn/bin/yarn.js");
		},
		(image) => {
			nodeRelease(image, "old");
			link(image, yarn, "../lib/node_modules/corepack/dist/yarn.js");
		},
		(today) => {
			nodeRelease(today, "today");
			link(today, yarn, "../lib/node_modules/corepack/dist/yarn.js");
		},
	);
	expect(report.goldenTrees).toEqual(["/usr/local/lib/node_modules/yarn"]);
	expect(report.conflicts).toEqual([]);
	expect(upper.split(" ")).toContain(yarn);
	expect(upper).not.toContain("usr/local/bin/node");
});

test("a tree the golden did not change stays today's", () => {
	const { upper, report } = fixture(
		"tree-untouched",
		() => {},
		(image) => {
			write(image, `${NM}/bun/bin/bun.exe=1`);
			link(image, "usr/local/bin/bun", "../lib/node_modules/bun/bin/bun.exe");
		},
		(today) => {
			write(today, `${NM}/bun/bin/bun.exe=2`);
			link(today, "usr/local/bin/bun", "../lib/node_modules/bun/bin/bun.exe");
		},
	);
	expect(report.goldenTrees).toEqual([]);
	expect(upper).not.toContain("node_modules/bun");
	expect(upper).not.toContain("usr/local/bin/bun");
});

test("an account file the old image lacks keeps today's entries", () => {
	const { report, merged } = fixture(
		"accounts-missing",
		(box) => writeAccounts(box, "root:0 postgres:113", "20400"),
		(image) => {
			writeAccounts(image, "root:0", "20300");
			fs.rmSync(join(image, "etc/shadow"));
		},
		(today) => writeAccounts(today, "root:0", "20500"),
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/shadow")).toBe(
		lines("root:*:20500:0:99999:7:::", "postgres:*:20400:0:99999:7:::"),
	);
});

test("an account file today's image lacks keeps the old image's entries, so untouched users are not dropped", () => {
	const { report, merged } = fixture(
		"accounts-missing-today",
		(box) => writeAccounts(box, "root:0 ubuntu:1000 postgres:113", "20400"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "20300"),
		(today) => {
			writeAccounts(today, "root:0 ubuntu:1000", "20500");
			fs.rmSync(join(today, "etc/shadow"));
		},
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/shadow")).toBe(
		lines(
			"root:*:20300:0:99999:7:::",
			"ubuntu:*:20300:0:99999:7:::",
			"postgres:*:20400:0:99999:7:::",
		),
	);
});

test("a name listed twice is a conflict", () => {
	const { report } = fixture(
		"accounts-duplicate",
		(box) => {
			writeAccounts(box, "root:0 postgres:113", "20300");
			fs.appendFileSync(
				join(box, "etc/passwd"),
				"postgres:x:114:114::/:/bin/sh\n",
			);
		},
		(image) => writeAccounts(image, "root:0", "20300"),
		(today) => writeAccounts(today, "root:0 newsvc:120", "20300"),
	);
	expect(report.conflicts).toContain("/etc/passwd (duplicate postgres)");
});

test("a password change the golden forced (lastchg 0) carries over", () => {
	const { report, merged } = fixture(
		"accounts-golden-set-0",
		(box) => writeAccounts(box, "root:0 ubuntu:1000", "0"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "20300"),
		(today) => writeAccounts(today, "root:0 ubuntu:1000 newsvc:120", "20500"),
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/shadow")).toBe(
		lines(
			"root:*:0:0:99999:7:::",
			"ubuntu:*:0:0:99999:7:::",
			"newsvc:*:20500:0:99999:7:::",
		),
	);
});

test("a password change today's image forces (lastchg 0) is kept", () => {
	const { report, merged } = fixture(
		"accounts-image-set-0",
		(box) => writeAccounts(box, "root:0 ubuntu:1000 postgres:113", "20400"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "20300"),
		(today) => writeAccounts(today, "root:0 ubuntu:1000 newsvc:120", "0"),
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/shadow")).toBe(
		lines(
			"root:*:0:0:99999:7:::",
			"ubuntu:*:0:0:99999:7:::",
			"newsvc:*:0:0:99999:7:::",
			"postgres:*:20400:0:99999:7:::",
		),
	);
});

test("a forced password change the golden cleared stays cleared", () => {
	const { report, merged } = fixture(
		"accounts-golden-cleared-0",
		(box) => writeAccounts(box, "root:0 ubuntu:1000", "20400"),
		(image) => writeAccounts(image, "root:0 ubuntu:1000", "0"),
		(today) => writeAccounts(today, "root:0 ubuntu:1000 newsvc:120", "0"),
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/shadow")).toBe(
		lines(
			"root:*:20400:0:99999:7:::",
			"ubuntu:*:20400:0:99999:7:::",
			"newsvc:*:0:0:99999:7:::",
		),
	);
});

test("root's npm cache follows today's image instead of holding, and is listed as not copied", () => {
	const { upper, report } = fixture(
		"npm-cache",
		(box) =>
			write(box, "root/.npm/_cacache/index-v5/a=golden root/.npm/_logs/l=g"),
		(image) =>
			write(image, "root/.npm/_cacache/index-v5/a=old root/.npm/_logs/l=o"),
		(today) =>
			write(today, "root/.npm/_cacache/index-v5/a=today root/.npm/_logs/l=t"),
	);
	expect(report.conflicts).toEqual([]);
	expect(upper).not.toContain("root/.npm/_cacache");
	expect(upper).not.toContain("root/.npm/_logs");
	expect(report.notCopied).toEqual(
		expect.arrayContaining(["/root/.npm/_cacache", "/root/.npm/_logs"]),
	);
});

test("an old image with no account files at all keeps today's entries, and the golden's users are expected", () => {
	const { report, merged, accounts } = fixture(
		"accounts-none",
		(box) => writeAccounts(box, "root:0 postgres:113", "20400"),
		(image) => {
			writeAccounts(image, "root:0", "20300");
			for (const f of ["passwd", "group", "shadow"])
				fs.rmSync(join(image, "etc", f));
		},
		(today) => writeAccounts(today, "root:0", "20500"),
	);
	expect(report.conflicts).toEqual([]);
	expect(merged("etc/passwd")).toBe(
		lines(
			"root:x:0:0::/home/root:/bin/sh",
			"postgres:x:113:113::/home/postgres:/bin/sh",
		),
	);
	expect(accounts).toBe(
		"user root 0\nuser postgres 113\ngroup root 0\ngroup postgres 113\n",
	);
});

test("machine ids follow today's image and are listed as not copied, so forks of a template do not share the golden's", () => {
	const ids = (root: string, id: string) =>
		write(root, `etc/machine-id=${id} var/lib/dbus/machine-id=${id}`);
	const { upper, report } = fixture(
		"machine-id",
		(box) => ids(box, "golden"),
		(image) => ids(image, "old"),
		(today) => ids(today, "today"),
	);
	expect(report.conflicts).toEqual([]);
	expect(upper).not.toContain("machine-id");
	expect(report.notCopied).toEqual(
		expect.arrayContaining(["/etc/machine-id", "/var/lib/dbus/machine-id"]),
	);
});

test("the golden's /etc/gitconfig is the user's and is kept", () => {
	const { upper, report } = fixture(
		"gitconfig",
		(box) => write(box, "etc/gitconfig=golden"),
		(image) => write(image, "etc/gitconfig=old"),
		(today) => write(today, "etc/gitconfig=today"),
	);
	expect(report.conflicts).toEqual([]);
	expect(upper).toContain("etc/gitconfig");
});

const LIB = "usr/lib/x86_64-linux-gnu/libcups.so.2";
/** libcups2 at versions old, golden and today, with the golden's .list named `list`. */
function cups(
	name: string,
	versions: [string, string, string],
	list: string,
	conffile = false,
	golden: (box: string) => void = () => {},
	images: {
		old?: (root: string) => void;
		today?: (root: string) => void;
	} = {},
) {
	const [atOld, atGolden, atToday] = versions;
	return fixture(
		name,
		(box) => {
			writeStatus(box, `base libcups2=${atGolden}`);
			write(box, `${LIB}=golden`);
			fs.mkdirSync(join(box, "var/lib/dpkg/info"), { recursive: true });
			fs.writeFileSync(
				join(box, "var/lib/dpkg/info", list),
				`/usr/lib\n/${LIB}\n`,
			);
			golden(box);
		},
		(image) => {
			writeStatus(image, `base libcups2=${atOld}`);
			write(image, `${LIB}=old`);
			images.old?.(image);
		},
		(today) => {
			writeStatus(today, `base libcups2=${atToday}`);
			if (conffile)
				fs.writeFileSync(
					join(today, "var/lib/dpkg/status"),
					status(`base libcups2=${atToday}`).replace(
						`Version: ${atToday}\n`,
						`Version: ${atToday}\nConffiles:\n /${LIB} ${"0".repeat(32)}\n`,
					),
				);
			write(today, `${LIB}=today`);
			images.today?.(today);
		},
	);
}

test("a file of a package whose stanza comes from the golden follows the golden", () => {
	const { upper, report } = cups(
		"package-file",
		["2.4.1", "2.4.7", "2.4.2"],
		"libcups2:amd64.list",
	);
	expect(report.conflicts).toEqual([]);
	expect(upper).toContain(LIB);
});

test("a package today's image has at a newer version than the golden is today's: its stanza, files and info files", () => {
	const { upper, report, expected } = cups(
		"package-newer",
		["2.4.1", "2.4.2", "2.4.7"],
		"libcups2:amd64.list",
	);
	expect(report.conflicts).toEqual([]);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(upper).not.toContain(LIB);
	expect(upper).not.toContain("libcups2:amd64.list");
	expect(expected).toContain("libcups2:amd64=2.4.7\n");
});

const writeText = (root: string, path: string, text: string) => {
	fs.mkdirSync(dirname(join(root, path)), { recursive: true });
	fs.writeFileSync(join(root, path), text);
};
const [U9, U10, U11] = ["9", "10", "11"].map((u) => `2.4.2-3+deb12u${u}`) as [
	string,
	string,
	string,
];

test("a golden older than both images that the user did not pin takes today's package, as on 669adadc", () => {
	const { upper, report } = cups(
		"package-older-golden",
		[U11, U9, U10],
		"libcups2:amd64.list",
	);
	expect(report.conflicts).toEqual([]);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(upper).not.toContain(LIB);
});

/** libcups2 at 669adadc's versions with this apt preferences file in the golden. */
const pinnedBy = (name: string, preferences: string, source = "") =>
	cups(name, [U11, U9, U10], "libcups2:amd64.list", false, (box) => {
		writeText(box, "etc/apt/preferences.d/pins", preferences);
		if (source)
			fs.writeFileSync(
				join(box, "var/lib/dpkg/status"),
				status(`base libcups2=${U9}`).replace(
					"Package: libcups2\n",
					`Package: libcups2\nSource: ${source}\n`,
				),
			);
	}).report;

test("any apt pin of the package holds it: a release pin at 990, a Package: * origin pin, name:arch, and src:", () => {
	for (const [name, preferences, source] of [
		[
			"pin-release",
			"Package: libcups2\nPin: release a=bookworm\nPin-Priority: 990\n",
		],
		[
			"pin-all",
			"Package: *\nPin: release a=bookworm-backports\nPin-Priority: 100\n",
		],
		[
			"pin-arch",
			`Package: libcups2:amd64\nPin: version ${U9}\nPin-Priority: 1001\n`,
		],
		[
			"pin-src",
			"Package: src:cups\nPin: origin deb.debian.org\nPin-Priority: -1\n",
			"cups (2.4.2-3)",
		],
	]) {
		const report = pinnedBy(name ?? "", preferences ?? "", source);
		expect(report.packagesFromToday).toEqual([]);
		expect(report.conflicts).toEqual([`/${LIB}`]);
	}
});

test("apt reads preference field names in any case, so a lowercase package:/pin: stanza holds", () => {
	const report = pinnedBy(
		"pin-lowercase",
		"package: libcups2\npin: release a=bookworm\npin-priority: 990\n",
	);
	expect(report.packagesFromToday).toEqual([]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("apt preferences stanzas split on a blank line that holds spaces, so a second stanza's pin counts", () => {
	const report = pinnedBy(
		"pin-spaced",
		"Package: zlib\nPin: version 1\n  \nPackage: libcups2\nPin: version 1\nPin-Priority: 1001\n",
	);
	expect(report.packagesFromToday).toEqual([]);
});

test("an empty Package line names no package: the Pin line under it is not read as one", () => {
	const report = pinnedBy(
		"pin-empty",
		"Package:\nPin: version *\nPin-Priority: 1001\n",
	);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
});

test("a conffile of today's package that the user deleted stays deleted", () => {
	const conf = "etc/cups/client.conf";
	const { whiteouts, report } = cups(
		"package-conffile-deleted",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) => fs.rmSync(join(box, conf)),
		{
			old: (image) => write(image, `${conf}=old`),
			today: (today) => {
				write(today, `${conf}=today`);
				writeText(
					today,
					"var/lib/dpkg/info/libcups2:amd64.list",
					`/usr/lib\n/${LIB}\n/${conf}\n`,
				);
				fs.writeFileSync(
					join(today, "var/lib/dpkg/status"),
					status(`base libcups2=${U10}`).replace(
						`Version: ${U10}\n`,
						`Version: ${U10}\nConffiles:\n /${conf} ${"0".repeat(32)}\n`,
					),
				);
			},
		},
	);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(whiteouts.split(" ")).toContain(`/${conf}`);
});

test("a package the user holds with dpkg still holds when today's image has it at a newer version", () => {
	const { report } = cups(
		"package-dpkg-hold",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) =>
			fs.writeFileSync(
				join(box, "var/lib/dpkg/status"),
				status(`base libcups2=${U9}`).replace(
					"Package: libcups2\nStatus: install ok installed",
					"Package: libcups2\nStatus: hold ok installed",
				),
			),
	);
	expect(report.packagesFromToday).toEqual([]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

/** The golden's dpkg status with libcups2's Status line replaced. */
const cupsStatus = (version: string, line: string) => (box: string) =>
	fs.writeFileSync(
		join(box, "var/lib/dpkg/status"),
		status(`base libcups2=${version}`).replace(
			"Package: libcups2\nStatus: install ok installed",
			`Package: libcups2\nStatus: ${line}`,
		),
	);

test("a package the user holds at the old image's version still holds when today's image has it newer", () => {
	const { report } = cups(
		"package-held-at-old",
		["2.4.1", "2.4.1", "2.4.7"],
		"libcups2:amd64.list",
		false,
		cupsStatus("2.4.1", "hold ok installed"),
	);
	expect(report.packagesFromToday).toEqual([]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a package the user removed, leaving its config files, is never put back from today's image", () => {
	const { report } = cups(
		"package-config-files",
		["2.4.1", "2.4.1", "2.4.7"],
		"libcups2:amd64.list",
		false,
		cupsStatus("2.4.1", "deinstall ok config-files"),
	);
	expect(report.packagesFromToday).toEqual([]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("info files follow their package by arch: today's amd64 package does not take the golden's i386 one", () => {
	const info = "var/lib/dpkg/info";
	const { upper, report } = cups(
		"package-two-arches",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) => {
			fs.appendFileSync(
				join(box, "var/lib/dpkg/status"),
				"Package: libcups2\nStatus: install ok installed\nArchitecture: i386\nVersion: 1\n\n",
			);
			write(
				box,
				`${info}/libcups2:i386.list=/usr/lib/i386 ${info}/libcups2:amd64.md5sums=golden`,
			);
		},
		{ today: (today) => write(today, `${info}/libcups2:amd64.md5sums=today`) },
	);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(upper.split(" ")).toContain(`${info}/libcups2:i386.list`);
	expect(upper).not.toContain("libcups2:amd64");
	expect(report.conflicts).toEqual([]);
});

test("a file of today's package that the older golden lacks is not whited out", () => {
	const doc = "usr/share/doc/libcups2/NEWS";
	const { whiteouts, report } = cups(
		"package-file-gone",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) => fs.rmSync(join(box, doc)),
		{
			old: (image) => write(image, `${doc}=old`),
			today: (today) => {
				write(today, `${doc}=today`);
				writeText(
					today,
					"var/lib/dpkg/info/libcups2:amd64.list",
					`/usr/lib\n/${LIB}\n/${doc}\n`,
				);
			},
		},
	);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(whiteouts).not.toContain(doc);
});

test("a package file the user moved aside with dpkg-divert --local is theirs, not the package's", () => {
	const { report } = cups(
		"package-diverted",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) =>
			writeText(
				box,
				"var/lib/dpkg/diversions",
				`/${LIB}\n/${LIB}.distrib\n:\n`,
			),
	);
	expect(report.packagesFromToday).toEqual(["libcups2:amd64"]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a package an apt preferences stanza pins to a version still holds when today's image has it newer", () => {
	const { report } = cups(
		"package-apt-pin",
		[U11, U9, U10],
		"libcups2:amd64.list",
		false,
		(box) =>
			writeText(
				box,
				"etc/apt/preferences.d/cups.pref",
				`Package: libcups*\nPin: version ${U9}\nPin-Priority: 1001\n`,
			),
	);
	expect(report.packagesFromToday).toEqual([]);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a conffile of a package today's image has at a newer version still holds when both changed it", () => {
	const { report } = cups(
		"package-newer-conffile",
		["2.4.1", "2.4.2", "2.4.7"],
		"libcups2:amd64.list",
		true,
	);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a package file holds when the golden lists it under the same name at another arch", () => {
	const { report } = cups(
		"package-arch",
		["2.4.1", "2.4.7", "2.4.2"],
		"libcups2:i386.list",
	);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a package file holds when today's image changed it without changing the package", () => {
	const { report } = cups(
		"package-edited",
		["2.4.1", "2.4.7", "2.4.1"],
		"libcups2:amd64.list",
	);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("a package's conffile today's image changed holds, as an edited sshd_config does", () => {
	const { report } = cups(
		"package-conffile",
		["2.4.1", "2.4.7", "2.4.2"],
		"libcups2:amd64.list",
		true,
	);
	expect(report.conflicts).toEqual([`/${LIB}`]);
});

test("colord's device database follows today's image instead of holding", () => {
	const db = "var/lib/colord/storage.db";
	const { upper, report } = fixture(
		"colord",
		(box) => write(box, `${db}=golden`),
		(image) => write(image, `${db}=old`),
		(today) => write(today, `${db}=today`),
	);
	expect(report.conflicts).toEqual([]);
	expect(upper).not.toContain(db);
	expect(report.notCopied).toContain("/var/lib/colord");
});

test.skipIf(process.platform !== "linux")(
	"tree holds no entry lines: its memory does not grow with the size of each entry, and hashing in chunks changes nothing",
	() => {
		const make = (top: string, xattrBytes: number) => {
			const done = Bun.spawnSync([
				"python3",
				"-I",
				"-c",
				`import os, sys
top, size = sys.argv[1], int(sys.argv[2])
os.makedirs(top)
for i in range(1000):
    p = os.path.join(top, "d%d" % (i % 7), "f%d" % i)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "w").write("x")
    if size:
        os.setxattr(p, "user.pad", b"a" * size)`,
				top,
				String(xattrBytes),
			]);
			if (done.exitCode !== 0) throw new Error(done.stderr.toString());
		};
		const plain = join(dir, "lines-plain");
		const padded = join(dir, "lines-padded");
		make(plain, 0);
		make(padded, 3500);
		const tree = (top: string, chunk: string) => {
			const out = join(dir, `${chunk}-${top.endsWith("plain") ? "p" : "x"}`);
			const done = Bun.spawnSync(["python3", "-I", ROOTDIFF, "tree", top], {
				env: {
					...process.env,
					TREE_CHUNK: chunk,
					TREE_BUCKETS: `${out}.buckets`,
					TREE_PATHS: `${out}.paths`,
				},
			});
			return {
				printed: done.stdout.toString(),
				buckets: fs.readFileSync(`${out}.buckets`, "utf8"),
				paths: fs.readFileSync(`${out}.paths`, "utf8"),
				rss: done.resourceUsage?.maxRSS ?? 0,
			};
		};
		const small = tree(plain, "32");
		const big = tree(padded, "32");
		const whole = tree(padded, "100000");
		expect(big.printed.split(" ")[0]).toBe("1007");
		expect(big.printed).not.toBe(small.printed);
		expect({ ...whole, rss: 0 }).toEqual({ ...big, rss: 0 });
		// Held as lines, 1000 entries of ~7 KB grow it by about 20 MB.
		expect(big.rss - small.rss).toBeLessThan(8 * 1024 * 1024);
	},
);
