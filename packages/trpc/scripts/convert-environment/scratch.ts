import { Drive, Sandbox } from "@vercel/sandbox";
import {
	deleteOwnDrive,
	deleteSandbox,
	findDrive,
} from "../../src/lib/sandbox/vercel";
import { credentials } from "./box";
import { isScratch } from "./names";

export interface Cleaned {
	total: number;
	left: string[];
}

interface Listed {
	name: string;
	createdAt: number;
}

export interface ScratchOps {
	boxes(prefix: string): Promise<Listed[]>;
	drives(prefix: string): Promise<Listed[]>;
	deleteBox(name: string): Promise<unknown>;
	deleteDrive(name: string): Promise<unknown>;
	driveExists(name: string): Promise<boolean>;
}

export const vercelOps: ScratchOps = {
	boxes: async (prefix) =>
		(
			await (
				await Sandbox.list({
					...credentials(),
					namePrefix: prefix,
					sortBy: "name",
				})
			).toArray()
		).map((box) => ({ name: box.name, createdAt: box.createdAt })),
	drives: async (prefix) =>
		(
			await (
				await Drive.list({
					...credentials(),
					namePrefix: prefix,
					sortBy: "name",
				})
			).toArray()
		).map((drive) => ({
			name: drive.name,
			createdAt: drive.createdAt.getTime(),
		})),
	deleteBox: (name) => deleteSandbox(name, { madeByCaller: true }),
	deleteDrive: deleteOwnDrive,
	driveExists: async (name) => (await findDrive(name)) !== null,
};

/**
 * Deletes every scratch box, then every scratch drive, under `prefix` and
 * older than `minAgeMs`, and lists again until nothing is left. Only a
 * listing that comes back empty counts as cleaned.
 */
export async function deleteScratch(
	prefix: string,
	minAgeMs: number,
	ops: ScratchOps = vercelOps,
	extraDrives: readonly string[] = [],
): Promise<Cleaned> {
	const found = async () => {
		const now = Date.now();
		const keep = (item: Listed) =>
			isScratch(item.name, prefix) && now - item.createdAt >= minAgeMs;
		const [boxes, drives, extras] = await Promise.all([
			ops.boxes(prefix),
			ops.drives(prefix),
			Promise.all(
				extraDrives.map(async (name) =>
					(await ops.driveExists(name)) ? name : null,
				),
			),
		]);
		return {
			boxes: boxes.filter(keep).map((box) => box.name),
			drives: [
				...drives.filter(keep).map((drive) => drive.name),
				...extras.filter((name) => name !== null),
			],
		};
	};
	let left = await found();
	const total = left.boxes.length + left.drives.length;
	for (
		let round = 0;
		round < 3 && left.boxes.length + left.drives.length;
		round++
	) {
		await Promise.allSettled(left.boxes.map(ops.deleteBox));
		await Promise.allSettled(left.drives.map(ops.deleteDrive));
		left = await found();
	}
	return { total, left: [...left.boxes, ...left.drives] };
}

/** What one run made, cleaned up by its prefix once, however the run ends. */
export class Run {
	private stopping = false;
	private readonly making = new Set<Promise<unknown>>();
	private readonly extraDrives = new Set<string>();
	private recording: Promise<unknown> | null = null;
	private cleaning: Promise<Cleaned> | null = null;

	constructor(
		readonly prefix: string,
		private readonly ops: ScratchOps = vercelOps,
	) {}

	/** Starts a create. Refused once cleanup has started; cleanup waits for one in flight. */
	make<T>(create: () => Promise<T>): Promise<T> {
		if (this.stopping) return Promise.reject(new Error("cleanup has started"));
		const made = create();
		const settled = made.then(
			() => {},
			() => {},
		);
		this.making.add(settled);
		void settled.then(() => this.making.delete(settled));
		return made;
	}

	/** A drive outside the prefix that cleanup deletes unless `record` committed it. */
	extraDrive(name: string): string {
		this.extraDrives.add(name);
		return name;
	}

	/** The drive leaves the cleanup list for the write and comes back unless the write returns true. */
	record(drive: string, write: () => Promise<boolean>): Promise<boolean> {
		if (this.stopping) {
			return Promise.reject(new Error("cleanup has started: nothing recorded"));
		}
		this.extraDrives.delete(drive);
		const written = write().then(
			(ok) => {
				if (!ok) this.extraDrives.add(drive);
				return ok;
			},
			(error: unknown) => {
				this.extraDrives.add(drive);
				throw error;
			},
		);
		this.recording = written.catch(() => {});
		return written;
	}

	cleanUp(): Promise<Cleaned> {
		this.stopping = true;
		this.cleaning ??= (async () => {
			await Promise.all(this.making);
			await this.recording;
			return deleteScratch(this.prefix, 0, this.ops, [...this.extraDrives]);
		})();
		return this.cleaning;
	}
}
