import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DEFAULT_TASK_PANEL_WIDTH = 440;
export const MIN_TASK_PANEL_WIDTH = 360;
export const MAX_TASK_PANEL_WIDTH = 720;

interface TaskPanelWidthState {
	width: number;
	setWidth: (width: number) => void;
}

export const useTaskPanelWidthStore = create<TaskPanelWidthState>()(
	persist(
		(set) => ({
			width: DEFAULT_TASK_PANEL_WIDTH,
			setWidth: (width) =>
				set({
					width: Math.max(
						MIN_TASK_PANEL_WIDTH,
						Math.min(MAX_TASK_PANEL_WIDTH, Math.round(width)),
					),
				}),
		}),
		{ name: "chat-task-panel-width", version: 1 },
	),
);
