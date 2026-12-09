import { afterAll, expect, test } from "bun:test";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const ROOTDIFF = join(import.meta.dir, "on-box", "rootdiff.py");
const dir = mkdtempSync(join(tmpdir(), "rootdiff-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const stanza = (name: string) =>
	`Package: ${name}\nStatus: install ok installed\nArchitecture: amd64\nVersion: 1`;
const STATUS = `${stanza("base")}\n\n${stanza("libc")}\n\n`;

function write(root: string, path: string, content: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
}

function rootdiff(...args: string[]) {
	const done = Bun.spawnSync(["python3", "-I", ROOTDIFF, ...args]);
	if (done.exitCode !== 0) throw new Error(done.stderr.toString());
}

/** The golden's image, today's image, a golden on the old one, and the work dir, as a box has them. */
function fixture(name: string, golden: (root: string) => void) {
	const [image, today, box, m] = ["image", "today", "box", "m"].map((part) =>
		join(dir, name, part),
	) as [string, string, string, string];
	write(image, "usr/bin/tool", "v1");
	write(image, "etc/conf", "c1");
	write(image, "usr/lib/x/a.so", "a");
	write(image, "usr/lib/x/b.so", "b");
	write(image, "opt/kit/inner", "i");
	write(image, "var/lib/dpkg/status", STATUS);
	cpSync(image, today, { recursive: true });
	write(today, "usr/bin/tool", "v2");
	write(today, "etc/conf", "c2");
	cpSync(image, box, { recursive: true });
	golden(box);
	mkdirSync(m);
	rootdiff("manifest", image, join(m, "b_old.tsv"));
	rootdiff("manifest", today, join(m, "b_new.tsv"));
	cpSync(join(image, "var/lib/dpkg/status"), join(m, "status.b_old"));
	cpSync(join(today, "var/lib/dpkg/status"), join(m, "status.b_new"));
	rootdiff("diff", box, m);
	const list = (file: string) =>
		readFileSync(join(m, file), "utf8").split("\0").filter(Boolean).sort();
	return {
		upper: list("upper.list"),
		whiteouts: list("whiteouts.list"),
		report: JSON.parse(readFileSync(join(m, "diff.json"), "utf8")),
		merged: join(m, "status.merged"),
	};
}

test("the upper holds what the golden changed, whiteouts what it removed, and none under a directory it replaced with a link", () => {
	const { upper, whiteouts, report, merged } = fixture("changed", (box) => {
		write(box, "usr/bin/tool", "golden");
		write(box, "usr/local/bin/mine", "m");
		rmSync(join(box, "usr/lib/x/b.so"));
		rmSync(join(box, "opt/kit"), { recursive: true });
		symlinkSync("/srv/kit", join(box, "opt/kit"));
		write(box, "var/lib/dpkg/status", `${STATUS}${stanza("cowsay")}\n\n`);
	});
	expect(upper).toEqual([
		"opt",
		"opt/kit",
		"usr",
		"usr/bin",
		"usr/bin/tool",
		"usr/lib",
		"usr/lib/x",
		"usr/local",
		"usr/local/bin",
		"usr/local/bin/mine",
	]);
	expect(whiteouts).toEqual(["/usr/lib/x/b.so"]);
	expect(report).toMatchObject({
		conflicts: ["/usr/bin/tool"],
		statusAdded: 1,
	});
	expect(readFileSync(merged, "utf8")).toBe(`${STATUS}${stanza("cowsay")}\n\n`);
});

test("a golden that added no package leaves the package database to today's image", () => {
	const { upper, whiteouts, report, merged } = fixture("unchanged", () => {});
	expect([upper, whiteouts]).toEqual([[], []]);
	expect(report).toMatchObject({ conflicts: [], statusAdded: 0 });
	expect(existsSync(merged)).toBe(false);
});
