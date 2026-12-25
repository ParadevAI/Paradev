import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

interface FileEditorPreferencesState {
	wrapLines: boolean;
	setWrapLines: (wrapLines: boolean) => void;
}

export const useFileEditorPreferencesStore =
	create<FileEditorPreferencesState>()(
		devtools(
			persist(
				(set) => ({
					wrapLines: false,
					setWrapLines: (wrapLines) => {
						set({ wrapLines });
					},
				}),
				{
					name: "file-editor-preferences",
				},
			),
			{ name: "FileEditorPreferencesStore" },
		),
	);

export const useFileEditorWrapLines = () =>
	useFileEditorPreferencesStore((state) => state.wrapLines);
export const useSetFileEditorWrapLines = () =>
	useFileEditorPreferencesStore((state) => state.setWrapLines);
