import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SANDBOX_PATHS } from "@superset/shared/sandbox/contract";
import { type Assets, loadSteps, walkRootfs } from "./manifest";

const BUNDLE = join(import.meta.dir, "..", "bundle");
const inHome = (path: string) => path.startsWith(`${SANDBOX_PATHS.home}/`);

describe("the sandbox user's home", () => {
	test("nothing the bundle installs, fetches or runs as a step writes into it", () => {
		expect(
			walkRootfs(join(BUNDLE, "rootfs"))
				.map((row) => row.dest)
				.filter(inHome),
		).toEqual([]);
		const assets: Assets = JSON.parse(
			readFileSync(join(BUNDLE, "assets.json"), "utf8"),
		);
		expect(
			Object.values(assets).flatMap((row) =>
				row.dest && inHome(row.dest) ? [row.dest] : [],
			),
		).toEqual([]);
		for (const step of loadSteps(join(BUNDLE, "steps.json"))) {
			const script = readFileSync(
				join(BUNDLE, "steps", `${step.name}.sh`),
				"utf8",
			);
			expect(script).not.toMatch(/SUPERSET_USER_HOME|\$\{?HOME\b|\/home\//);
			expect(step.inputs.filter(inHome)).toEqual([]);
		}
	});

	test("seed-home copies each seed file once, only where the home has none, and never a hash sidecar", () => {
		const dir = mkdtempSync(join(tmpdir(), "seed-home-"));
		const bundle = join(dir, "bundle");
		const seed = join(dir, "seed");
		const home = join(dir, "home");
		const bin = join(dir, "bin");
		for (const path of [
			join(bundle, "rootfs", "etc", "superset"),
			join(seed, ".config", "app"),
			home,
			bin,
		]) {
			mkdirSync(path, { recursive: true });
		}
		copyFileSync(join(BUNDLE, "setup"), join(bundle, "setup"));
		writeFileSync(
			join(bundle, "rootfs", "etc", "superset", "contract.sh"),
			`SUPERSET_STEPS_DIR='${dir}'\nSUPERSET_STATE_DIR='${join(dir, "state")}'\nSUPERSET_USER='ubuntu'\nSUPERSET_USER_HOME='${home}'\nSUPERSET_HOME_SEED_DIR='${seed}'\n`,
		);
		writeFileSync(join(bin, "runuser"), '#!/bin/sh\nshift 3\nexec "$@"\n');
		chmodSync(join(bin, "runuser"), 0o755);
		writeFileSync(join(seed, ".claude.json"), "seed\n");
		writeFileSync(join(seed, ".claude.json.hash"), "sidecar\n");
		writeFileSync(join(seed, ".config", "app", "First Run"), "");
		writeFileSync(join(home, ".claude.json"), "the person's\n");
		writeFileSync(join(home, ".claude.json.hash"), "an earlier bundle's\n");
		const seedHome = () =>
			spawnSync("bash", [join(bundle, "setup"), "seed-home"], {
				env: { PATH: `${bin}:${process.env.PATH}` },
				encoding: "utf8",
			}).status;

		try {
			expect(seedHome()).toBe(0);
			expect(readFileSync(join(home, ".claude.json"), "utf8")).toBe(
				"the person's\n",
			);
			expect(existsSync(join(home, ".config", "app", "First Run"))).toBe(true);
			expect(readdirSync(home).sort()).toEqual([".claude.json", ".config"]);

			unlinkSync(join(home, ".config", "app", "First Run"));
			unlinkSync(join(home, ".claude.json"));
			expect(seedHome()).toBe(0);
			expect(readdirSync(join(home, ".config", "app"))).toEqual([]);
			expect(existsSync(join(home, ".claude.json"))).toBe(false);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
