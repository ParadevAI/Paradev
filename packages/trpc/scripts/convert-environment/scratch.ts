import { Drive, Sandbox } from "@vercel/sandbox";
import { credentials, findBox, findDrive } from "./box";
import { isSweepable } from "./names";

const DETACH_LIMIT_MS = 2 * 60 * 1000;

async function deleteBox(name: string): Promise<boolean> {
	const box = await findBox(name);
	if (!box) return true;
	if (box.status === "running") await box.stop().catch(() => {});
	await box.delete({ deleteOrphanSnapshots: true });
	return (await findBox(name)) === null;
}

async function deleteDrive(name: string): Promise<boolean> {
	const deadline = Date.now() + DETACH_LIMIT_MS;
	for (;;) {
		const drive = await findDrive(name);
		if (!drive) return true;
		if (!drive.currentSandboxName) {
			await drive.delete();
			return (await findDrive(name)) === null;
		}
		if (Date.now() > deadline) return false;
		await Bun.sleep(2000);
	}
}

export interface Cleaned {
	cleaned: number;
	total: number;
	left: string[];
}

/**
 * Everything a run made. A name is listed before the call that makes it, so
 * a create that times out is still cleaned up.
 */
export class Scratch {
	private readonly boxes = new Set<string>();
	private readonly drives = new Set<string>();
	private cleaning: Promise<Cleaned> | null = null;

	box(name: string): string {
		this.boxes.add(name);
		return name;
	}

	drive(name: string): string {
		this.drives.add(name);
		return name;
	}

	/** Deletes a box before the run ends; it stays listed, so cleanup checks it again. */
	async deleteNow(name: string): Promise<void> {
		if (!(await deleteBox(name))) throw new Error(`${name} was not deleted`);
	}

	keep(name: string): void {
		this.drives.delete(name);
	}

	cleanUp(): Promise<Cleaned> {
		this.cleaning ??= (async () => {
			const left: string[] = [];
			const tryDelete = async (
				name: string,
				remove: (name: string) => Promise<boolean>,
			) => {
				const gone = await remove(name).catch(() => false);
				if (!gone) left.push(name);
			};
			await Promise.all(
				[...this.boxes].map((name) => tryDelete(name, deleteBox)),
			);
			await Promise.all(
				[...this.drives].map((name) => tryDelete(name, deleteDrive)),
			);
			const total = this.boxes.size + this.drives.size;
			return { cleaned: total - left.length, total, left };
		})();
		return this.cleaning;
	}
}

/** Deletes scratch boxes and drives of any run older than `minAgeMs`. */
export async function sweep(minAgeMs: number): Promise<Cleaned> {
	const now = new Date();
	const scratch = new Scratch();
	const boxes = await Sandbox.list({
		...credentials(),
		namePrefix: "conv-",
		sortBy: "name",
	});
	for await (const box of boxes) {
		if (isSweepable(box.name, new Date(box.createdAt), now, minAgeMs)) {
			scratch.box(box.name);
		}
	}
	const drives = await Drive.list({ ...credentials() });
	for await (const drive of drives) {
		if (isSweepable(drive.name, drive.createdAt, now, minAgeMs)) {
			scratch.drive(drive.name);
		}
	}
	return scratch.cleanUp();
}
