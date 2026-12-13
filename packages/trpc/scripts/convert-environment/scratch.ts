import { Drive, Sandbox } from "@vercel/sandbox";
import { deleteOwnDrive, deleteSandbox } from "../../src/lib/sandbox/vercel";
import { credentials } from "./box";
import { isScratch } from "./names";

export type Cleaned = { total: number; left: string[]; unknown?: boolean };

export const cleanedLine = ({ total, left, unknown }: Cleaned) =>
	left.length
		? `NOT CLEANED, ${unknown ? "number left unknown" : `${left.length} left`}: ${left.join(" ")}`
		: `CLEANED ${total}/${total}`;

export const exitCode = (verdict: string, { left }: Cleaned) =>
	left.length
		? 3
		: verdict.startsWith("REFUSE")
			? 2
			: verdict.startsWith("PASS")
				? 0
				: 1;

type Listed = { name: string; createdAt: number }[];

export interface ScratchOps {
	boxes(prefix: string): Promise<Listed>;
	drives(prefix: string): Promise<Listed>;
	deleteBox(name: string): Promise<unknown>;
	deleteDrive(name: string): Promise<unknown>;
}

const listing = () => ({ ...credentials(), sortBy: "name" as const });
export const vercelOps: ScratchOps = {
	boxes: async (namePrefix) =>
		(await (await Sandbox.list({ ...listing(), namePrefix })).toArray()).map(
			({ name, createdAt }) => ({ name, createdAt }),
		),
	drives: async (namePrefix) =>
		(await (await Drive.list({ ...listing(), namePrefix })).toArray()).map(
			({ name, createdAt }) => ({ name, createdAt: createdAt.getTime() }),
		),
	deleteBox: (name) => deleteSandbox(name, { madeByCaller: true }),
	deleteDrive: deleteOwnDrive,
};

/** Only a listing that comes back empty counts as cleaned. */
export async function deleteScratch(
	prefix: string,
	minAgeMs: number,
	ops: ScratchOps = vercelOps,
	extraDrives: readonly string[] = [],
): Promise<Cleaned> {
	const found = async () => {
		const old = (listed: Listed) =>
			listed
				.filter(
					(item) =>
						isScratch(item.name, prefix) &&
						Date.now() - item.createdAt >= minAgeMs,
				)
				.map((item) => item.name);
		const [boxes, drives, extras] = await Promise.all([
			ops.boxes(prefix),
			ops.drives(prefix),
			Promise.all(extraDrives.map((name) => ops.drives(name))),
		]);
		const named = extras.flat().map((item) => item.name);
		return {
			boxes: old(boxes),
			drives: [
				...old(drives),
				...extraDrives.filter((name) => named.includes(name)),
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

export class Run {
	private stopping = false;
	private readonly making = new Set<Promise<unknown>>();
	private readonly extraDrives = new Set<string>();
	private readonly unsure: string[] = [];
	private recording: Promise<unknown> = Promise.resolve();
	private cleaning: Promise<Cleaned> | null = null;

	constructor(
		readonly prefix: string,
		private readonly ops: ScratchOps = vercelOps,
	) {}

	make<T>(create: () => Promise<T>): Promise<T> {
		if (this.stopping) return Promise.reject(new Error("cleanup has started"));
		const made = create();
		const settled = made.catch(() => {});
		this.making.add(settled);
		return made;
	}

	extraDrive(name: string): string {
		this.extraDrives.add(name);
		return name;
	}

	/**
	 * The drive leaves the cleanup list for the write and comes back when the write returns false.
	 * A write that throws may have committed, so its drive is kept and reported as left.
	 */
	record(drive: string, write: () => Promise<boolean>): Promise<boolean> {
		if (this.stopping) {
			return Promise.reject(new Error("cleanup has started: nothing recorded"));
		}
		this.extraDrives.delete(drive);
		const written = write().then((ok) => {
			if (!ok) this.extraDrives.add(drive);
			return ok;
		});
		written.catch(() => this.unsure.push(drive));
		this.recording = written.catch(() => {});
		return written;
	}

	cleanUp(): Promise<Cleaned> {
		this.stopping = true;
		this.cleaning ??= Promise.all([...this.making, this.recording])
			.then(() =>
				deleteScratch(this.prefix, 0, this.ops, [...this.extraDrives]),
			)
			.catch((error: unknown) => ({
				total: 0,
				left: [`(cleanup failed: ${String(error).slice(0, 200)})`],
				unknown: true,
			}))
			.then(({ total, left, unknown }) => ({
				total: total + this.unsure.length,
				left: [...left, ...this.unsure.map((d) => `${d} (record unknown)`)],
				unknown,
			}));
		return this.cleaning;
	}
}
