import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export interface PublisherState {
	lastPublishedAt: number | null;
	lastHash: string | null;
	optedInAt: number | null;
}

export interface PublisherStateStore {
	load: () => Promise<PublisherState | null>;
	save: (state: PublisherState) => Promise<void>;
}

const numberOrNull = (value: unknown) =>
	typeof value === "number" && Number.isFinite(value) ? value : null;

export function fileStateStore(path: string): PublisherStateStore {
	return {
		load: async () => {
			try {
				const raw: unknown = JSON.parse(await readFile(path, "utf8"));
				if (!raw || typeof raw !== "object") return null;
				const state = raw as Record<string, unknown>;
				return {
					lastPublishedAt: numberOrNull(state.lastPublishedAt),
					lastHash: typeof state.lastHash === "string" ? state.lastHash : null,
					optedInAt: numberOrNull(state.optedInAt),
				};
			} catch {
				return null;
			}
		},
		save: async (state) => {
			await mkdir(dirname(path), { recursive: true });
			const temp = `${path}.tmp`;
			await writeFile(temp, JSON.stringify(state), { mode: 0o600 });
			await rename(temp, path);
		},
	};
}
