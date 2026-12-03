// imgcost.mjs: what an upper.img at 95 % of a fresh workspace drive costs on the drive. Spike only.
// node imgcost.mjs start|measure <label>|wake|cleanup. Two drives on one box: A as PR 3 ships (mount nodelalloc),
// B the same image mounted with noinit_itable as well, so ext4lazyinit does not zero the inode tables.
import { Sandbox } from "@vercel/sandbox";
import { Drive } from "@vercel/drives";
const c = { token: process.env.VERCEL_TOKEN, teamId: process.env.VERCEL_ORG_ID, projectId: process.env.VERCEL_SANDBOX_PROJECT_ID };
const NAME = "ovl-slice-m1";
const sh = async (box, s) => { const r = await box.runCommand({ cmd: "bash", args: ["-c", s], sudo: true }); return (await r.stdout()) + (await r.stderr()); };
const out = (o) => console.log(JSON.stringify({ step: process.argv[2], at: new Date().toISOString(), ...o }));
// Per drive: allocated bytes of the image, the drive's used bytes, and sectors written to its block device since boot.
const MEASURE = `for d in a b; do m=/mnt/d$d; dev=$(basename $(findmnt -no SOURCE $m)); w=$(awk -v d=$dev '$3==d{print $10}' /proc/diskstats);
printf '%s alloc=%s apparent=%s drive_used=%s dev=%s written_bytes=%s\\n' $d $(du -B1 $m/upper.img | cut -f1) $(du -B1 --apparent-size $m/upper.img | cut -f1) $(df -B1 --output=used $m | tail -1) $dev $((w*512)); done;
ps -eo comm | grep -c ext4lazyinit | sed 's/^/lazyinit_threads=/'; df -h / | tail -1 | sed 's/^/root: /'; for d in a b; do df -h /var/lib/u$d | tail -1 | sed "s/^/upper $d: /"; done`;

switch (process.argv[2]) {
	case "start": {
		for (const d of ["ovl-slice-d5a", "ovl-slice-d5b"]) await Drive.getOrCreate({ ...c, name: d, region: "sfo1" });
		const box = await Sandbox.create({ ...c, name: NAME, image: "superset-hostsvc", region: "sfo1", persistent: true, snapshotExpiration: 86400_000, timeout: 60 * 60_000, resources: { vcpus: 8 },
			mounts: { "/mnt/da": { drive: "ovl-slice-d5a", mode: "read-write" }, "/mnt/db": { drive: "ovl-slice-d5b", mode: "read-write" } }, tags: { spike: "ovl-slice" } });
		const pre = await sh(box, `df -B1 /mnt/da /mnt/db; findmnt -no SOURCE,FSTYPE,OPTIONS /mnt/da; df -h /; lsblk -b -o NAME,SIZE | head; ${MEASURE.split("ps -eo")[0].replace(/\$\(du[^)]*\)/g, "-")}`);
		// Exactly what superset-overlay-root does, timed.
		const mk = await sh(box, `for d in a b; do m=/mnt/d$d; avail=$(df -B1 --output=avail $m | tail -1); s=$(date +%s%N);
truncate -s $((avail / 100 * 95)) $m/upper.img.new; mkfs.ext4 -q -F -m 0 $m/upper.img.new; mv -T $m/upper.img.new $m/upper.img; e=$(date +%s%N);
echo "$d size=$((avail / 100 * 95)) mkfs_ms=$(( (e-s)/1000000 ))"; done; dumpe2fs -h /mnt/da/upper.img 2>/dev/null | grep -E 'Inode count|Block count|Inodes per group|Inode size|Journal size|Filesystem features'`);
		const mnt = await sh(box, `mkdir -p /var/lib/ua /var/lib/ub; s=$(date +%s%N); mount -o loop,noatime,nodelalloc /mnt/da/upper.img /var/lib/ua; e=$(date +%s%N); echo "a mount_ms=$(( (e-s)/1000000 ))";
s=$(date +%s%N); mount -o loop,noatime,nodelalloc,noinit_itable /mnt/db/upper.img /var/lib/ub; e=$(date +%s%N); echo "b mount_ms=$(( (e-s)/1000000 ))"`);
		out({ pre, mkfs: mk, mount: mnt, after_mkfs: await sh(box, MEASURE) });
		break;
	}
	case "measure": {
		const box = await Sandbox.get({ ...c, name: NAME, resume: false });
		out({ label: process.argv[3], m: await sh(box, MEASURE) });
		break;
	}
	case "wake": {
		const box = await Sandbox.get({ ...c, name: NAME, resume: false });
		const s = Date.now(); await box.stop();
		for (let i = 0; i < 120; i++) { const b = await Sandbox.get({ ...c, name: NAME, resume: false }); if (b.status === "stopped") break; await new Promise((r) => setTimeout(r, 2000)); }
		const stopped = Date.now() - s;
		const w = await Sandbox.get({ ...c, name: NAME, resume: false });
		const r = await sh(w, `for d in a b; do s=$(date +%s%N); e2fsck -p /mnt/d$d/upper.img >/dev/null; rc=$?; e=$(date +%s%N); echo "$d e2fsck_ms=$(( (e-s)/1000000 )) rc=$rc"; done;
mkdir -p /var/lib/ua /var/lib/ub; s=$(date +%s%N); mount -o loop,noatime,nodelalloc /mnt/da/upper.img /var/lib/ua; e=$(date +%s%N); echo "a mount_ms=$(( (e-s)/1000000 ))";
mount -o loop,noatime,nodelalloc,noinit_itable /mnt/db/upper.img /var/lib/ub; for d in a b; do echo "$d inodes $(df -i --output=itotal /var/lib/u$d | tail -1)"; done`);
		out({ stop_ms: stopped, wake: r, after_wake: await sh(w, MEASURE) });
		break;
	}
	case "alt": {
		// Bounded alternatives, measured to completion: lazy init off writes at mkfs what lazyinit would write later.
		const box = await Sandbox.get({ ...c, name: NAME, resume: false });
		const r = await sh(box, `cd /mnt/db; avail=$(df -B1 --output=avail /mnt/db | tail -1); big=$((avail / 100 * 95));
try() { rm -f x.img; s=$(date +%s%N); truncate -s $2 x.img; mkfs.ext4 -q -F -m 0 $3 x.img; e=$(date +%s%N); echo "$1 size=$2 mkfs_ms=$(( (e-s)/1000000 )) alloc=$(du -B1 x.img | cut -f1) inodes=$(dumpe2fs -h x.img 2>/dev/null | awk -F: '/Inode count/{print $2+0}')"; rm -f x.img; }
try full_eager $big "-E lazy_itable_init=0,lazy_journal_init=0"
try full_eager_i1M $big "-i 1048576 -E lazy_itable_init=0,lazy_journal_init=0"
try root_size_eager $(df -B1 --output=size / | tail -1) "-E lazy_itable_init=0,lazy_journal_init=0"`);
		out({ alt: r });
		break;
	}
	case "cleanup": {
		try { const b = await Sandbox.get({ ...c, name: NAME, resume: false }); await b.delete(); out({ deleted: NAME }); } catch (e) { out({ skip: String(e).slice(0, 80) }); }
		for (const d of ["ovl-slice-d5a", "ovl-slice-d5b"]) for (let i = 0; i < 30; i++) { try { await (await Drive.get({ ...c, name: d })).delete(); out({ deleted: d }); break; } catch (e) { if (/not.?found|404/i.test(String(e))) break; await new Promise((r) => setTimeout(r, 5000)); } }
		break;
	}
}
