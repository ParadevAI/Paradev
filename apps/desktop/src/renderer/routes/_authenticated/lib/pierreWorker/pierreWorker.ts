import { canUseWASM } from "@pierre/diffs";
import type {
	WorkerInitializationRenderOptions,
	WorkerPoolOptions,
} from "@pierre/diffs/react";
import PierreDiffsWorker from "@pierre/diffs/worker/worker.js?worker";

export const createPierreWorker = (): Worker => new PierreDiffsWorker();

const HIGHLIGHT_WITH_WASM = canUseWASM();

export const PIERRE_POOL_OPTIONS: WorkerPoolOptions = HIGHLIGHT_WITH_WASM
	? {
			workerFactory: createPierreWorker,
			poolSize: 2,
			mainThreadMaxCharacters: 200_000,
		}
	: { workerFactory: createPierreWorker, poolSize: 8 };

export const PIERRE_HIGHLIGHTER_OPTIONS: WorkerInitializationRenderOptions = {
	preferredHighlighter: HIGHLIGHT_WITH_WASM ? "highlights" : "shiki-js",
};
