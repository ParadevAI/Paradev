import { create } from "zustand";

export interface ProjectLinkCandidate {
	id: string;
	name: string;
	repoUrl: string | null;
	hostNames: string[];
	isLocal: boolean;
}

type Choice = string | "create" | null;
interface State {
	candidates: ProjectLinkCandidate[] | null;
	incomplete: boolean;
	request: (
		candidates: ProjectLinkCandidate[],
		incomplete: boolean,
	) => Promise<Choice>;
	resolve: (choice: Choice) => void;
	registerConsumer: () => () => void;
}

let pending: ((choice: Choice) => void) | null = null;
let consumers = 0;
export const useProjectLinkChoice = create<State>((set) => ({
	candidates: null,
	incomplete: false,
	request: (candidates, incomplete) => {
		pending?.(null);
		pending = null;
		if (!consumers) return Promise.resolve(null);
		return new Promise((resolve) => {
			pending = resolve;
			set({ candidates, incomplete });
		});
	},
	resolve: (choice) => {
		const resolve = pending;
		pending = null;
		set({ candidates: null });
		resolve?.(choice);
	},
	registerConsumer: () => {
		consumers++;
		return () => {
			consumers--;
			if (!consumers) {
				pending?.(null);
				pending = null;
				set({ candidates: null });
			}
		};
	},
}));
