import { expect, test } from "bun:test";
import worker from "./worker.mjs";

function registry(disabled = false, candidate) {
	const files = {
		"stable/current.json": JSON.stringify({
			disabled,
			candidate,
			generation: "new",
			indexes: { "arch/app.db": "hash", "arch/app.db.sig": "hash" },
			files: { "nix/paradev-1.0.0.tar.gz": "etag" },
			flake: "nix/paradev-1.0.0.tar.gz",
		}),
		"stable/snapshots/old/arch/app.db": "old",
		"stable/snapshots/new/arch/app.db": "new",
		"stable/snapshots/new/arch/app.db.sig": "signature",
		"stable/snapshots/new/nix/paradev-1.0.0.tar.gz": "flake",
		"stable/snapshots/old/nix/paradev-0.9.0.tar.gz": "previous",
		"stable/published/nix/paradev-0.9.0.tar.gz": "old\n",
		"stable/snapshots/abandoned/arch/next.pkg.tar.zst": "obsolete",
		"stable/snapshots/next/arch/next.pkg.tar.zst": "staged",
		"stable/snapshots/next/arch/next.pkg.tar.zst.sig": "staged signature",
	};
	const bucket = {
		async head(key) {
			return files[key] ? { size: files[key].length } : null;
		},
		async get(key, options) {
			const body = files[key];
			if (!body) return null;
			const partial = options?.range?.get("Range") === "bytes=0-1";
			const length = partial ? 2 : body.length;
			return {
				size: body.length,
				httpEtag: '"test"',
				range: { offset: 0, length },
				body: body.slice(0, length),
				json: () => JSON.parse(body),
				text: () => body,
			};
		},
	};
	return (path, init) =>
		worker.fetch(new Request(`https://example.invalid/stable/${path}`, init), {
			STABLE: bucket,
		});
}

test("both halves of a signed index use the active snapshot", async () => {
	const get = registry();
	expect(await (await get("arch/app.db")).text()).toBe("new");
	expect(await (await get("arch/app.db.sig")).text()).toBe("signature");
	expect((await get("snapshots/old/arch/app.db")).status).toBe(404);
	expect((await get("current.json")).status).toBe(404);
});

test("only the candidate probe can read an unpromoted package and signature", async () => {
	const pkg = "arch/next.pkg.tar.zst";
	const candidate = {
		generation: "next",
		indexes: {},
		files: { [pkg]: "hash", [`${pkg}.sig`]: "signature" },
	};
	const get = registry(false, candidate);
	const headers = { "X-Paradev-Candidate": "next" };
	expect(await (await get(pkg, { headers })).text()).toBe("staged");
	for (const path of [pkg, `${pkg}.sig`]) {
		expect((await get(path, { headers })).status).toBe(200);
		expect((await get(path)).status).toBe(404);
		expect((await get(path, { method: "HEAD" })).status).toBe(404);
		expect((await registry()(path)).status).toBe(404);
	}
});

test("the first failed promotion hides indexes and package files", async () => {
	const get = registry(true);
	expect((await get("arch/app.db")).status).toBe(404);
	expect((await get("nix/paradev-1.0.0.tar.gz")).status).toBe(404);
});

test("an interrupted check leaves clients on the previous signed indexes", async () => {
	const candidate = { generation: "old", indexes: { "arch/app.db": "hash" } };
	const get = registry(false, candidate);
	const headers = { "X-Paradev-Candidate": "old" };
	expect(await (await get("arch/app.db", { headers })).text()).toBe("old");
	expect(await (await get("arch/app.db")).text()).toBe("new");
	expect((await registry(true, candidate)("arch/app.db")).status).toBe(404);
	expect((await registry()("arch/app.db", { headers })).status).toBe(404);
});

test("a locked flake input keeps its version when the rolling URL advances", async () => {
	const get = registry();
	expect(await (await get("paradev-flake.tar.gz")).text()).toBe("flake");
	const pinned = await get("nix/paradev-0.9.0.tar.gz");
	expect(pinned.headers.get("Cache-Control")).toContain("immutable");
	expect(await pinned.text()).toBe("previous");
});

test("a full R2 read can include a range without being a partial HTTP response", async () => {
	const get = registry();
	const whole = await get("paradev-flake.tar.gz");
	expect(whole.status).toBe(200);
	expect(whole.headers.get("Cache-Control")).toBe("no-store");
	const part = await get("nix/paradev-1.0.0.tar.gz", {
		headers: { Range: "bytes=0-1" },
	});
	expect(part.status).toBe(206);
	expect(part.headers.get("Content-Range")).toBe("bytes 0-1/5");
	expect(await part.text()).toBe("fl");
});
