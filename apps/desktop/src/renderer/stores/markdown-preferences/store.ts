import { create } from "zustand";
import { devtools, persist } from "zustand/middleware";

export type MarkdownStyle = "default" | "tufte";

interface MarkdownPreferencesState {
	style: MarkdownStyle;
	wrapCodeBlocks: boolean;
	setStyle: (style: MarkdownStyle) => void;
	setWrapCodeBlocks: (wrapCodeBlocks: boolean) => void;
}

export const useMarkdownPreferencesStore = create<MarkdownPreferencesState>()(
	devtools(
		persist(
			(set) => ({
				style: "default",
				wrapCodeBlocks: true,

				setStyle: (style) => {
					set({ style });
				},

				setWrapCodeBlocks: (wrapCodeBlocks) => {
					set({ wrapCodeBlocks });
				},
			}),
			{
				name: "markdown-preferences",
			},
		),
		{ name: "MarkdownPreferencesStore" },
	),
);

export const useMarkdownStyle = () =>
	useMarkdownPreferencesStore((state) => state.style);
export const useSetMarkdownStyle = () =>
	useMarkdownPreferencesStore((state) => state.setStyle);
export const useWrapCodeBlocks = () =>
	useMarkdownPreferencesStore((state) => state.wrapCodeBlocks);
export const useSetWrapCodeBlocks = () =>
	useMarkdownPreferencesStore((state) => state.setWrapCodeBlocks);
