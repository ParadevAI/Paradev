import { beforeEach, describe, expect, test } from "bun:test";
import { Drive, Sandbox } from "@vercel/sandbox";
import { stub } from "../../../test/stub";
import { COPY_DRIVE, recoverDrive, VERIFY_DRIVE } from "./recover-drive";
import * as vercel from "./vercel";

describe("recoverDrive", () => {
	const calls: string[] = [];
	let failAt: string | undefined;
	let changed = false;
	const source = {
		name: "original",
		region: "sfo1",
		driveId: "source",
		maxSize: 1000,
		snapshot: () => ({ drive: "original", mode: "snapshot" }),
		fork: async () => {
			calls.push("backup");
			return { name: "backup" };
		},
	};
	const install = async (name: string, backup: string) => {
		calls.push(`install ${name} ${backup}`);
	};
	beforeEach(() => {
		calls.length = 0;
		failAt = undefined;
		changed = false;
	});
	stub(Drive, {
		get: async () => ({
			...source,
			updatedAt: new Date(changed && calls.length > 0 ? 2 : 1),
		}),
		getOrCreate: async () => ({ ...source, name: "new" }),
	});
	stub(Sandbox, {
		create: async ({
			mounts,
			networkPolicy,
		}: {
			mounts: Record<string, unknown>;
			networkPolicy: string;
		}) => {
			expect(networkPolicy).toBe("deny-all");
			const copy = Boolean(mounts["/mnt/recovery-source"]);
			expect(mounts).toEqual({
				"/mnt/superset-drive": { drive: "new", mode: "read-write" },
				...(copy ? { "/mnt/recovery-source": source.snapshot() } : {}),
			});
			return {
				currentSession: () => ({
					runCommand: async ({
						args,
						cmd,
						sudo,
					}: {
						args: string[];
						cmd: string;
						sudo: boolean;
					}) => {
						expect({ cmd, sudo }).toEqual({ cmd: "bash", sudo: true });
						expect(args).toEqual([
							"-c",
							copy ? COPY_DRIVE : VERIFY_DRIVE,
							"recover",
							"ws",
						]);
						const step = copy ? "copy" : "verify";
						calls.push(step);
						return {
							exitCode: failAt === step ? 1 : 0,
							stderr: async () => "invalid layout",
						};
					},
				}),
			};
		},
	});
	stub(vercel, {
		deleteSandbox: async (_name: string, options: unknown) => {
			expect(options).toEqual({ madeByCaller: true });
			calls.push("stop");
			return true;
		},
		waitForDriveDetached: async () => {
			calls.push("detach");
			return true;
		},
		deleteOwnDrive: async (name: string) => {
			calls.push(`delete ${name}`);
			return true;
		},
	});
	test("a trial discards only the new drive after a second mount", async () => {
		await recoverDrive("ws", "original");
		expect(calls).toEqual([
			"copy",
			"stop",
			"detach",
			"verify",
			"stop",
			"detach",
			"delete new",
		]);
	});
	test("backs up the source before the guarded switch", async () => {
		await recoverDrive("ws", "original", install);
		expect(calls).toEqual([
			"copy",
			"stop",
			"detach",
			"verify",
			"stop",
			"detach",
			"backup",
			"install new backup",
		]);
	});
	test.each([
		"copy",
		"verify",
	])("a failed %s leaves the source in place", async (step) => {
		failAt = step;
		await expect(recoverDrive("ws", "original", install)).rejects.toThrow(
			"invalid layout",
		);
		expect(calls.slice(-2)).toEqual(["stop", "delete new"]);
		expect(calls).not.toContain("backup");
	});
	test("a source changed during copying cannot be replaced", async () => {
		changed = true;
		await expect(recoverDrive("ws", "original", install)).rejects.toThrow(
			"changed",
		);
		expect(calls.at(-1)).toBe("delete new");
	});
	test("a lost install response never deletes a possibly live replacement", async () => {
		await expect(
			recoverDrive("ws", "original", async () => {
				throw new Error("connection lost");
			}),
		).rejects.toThrow("connection lost");
		expect(calls.at(-1)).toBe("backup");
	});
});
