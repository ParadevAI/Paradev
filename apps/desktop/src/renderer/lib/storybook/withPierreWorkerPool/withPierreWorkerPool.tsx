import { WorkerPoolContextProvider } from "@pierre/diffs/react";
import type { Decorator } from "@storybook/react-vite";
import { DiffThemeSync } from "renderer/routes/_authenticated/components/DiffThemeSync";
import {
	PIERRE_HIGHLIGHTER_OPTIONS,
	PIERRE_POOL_OPTIONS,
} from "renderer/routes/_authenticated/lib/pierreWorker";

/**
 * The highlighter pool and theme the app's authenticated layout gives every
 * pane. Without the pool, Pierre renders nothing for a fence language it has
 * no grammar for.
 */
export const withPierreWorkerPool: Decorator = (Story) => (
	<WorkerPoolContextProvider
		poolOptions={PIERRE_POOL_OPTIONS}
		highlighterOptions={PIERRE_HIGHLIGHTER_OPTIONS}
	>
		<DiffThemeSync />
		<Story />
	</WorkerPoolContextProvider>
);
