import { createContext, useContext } from "react";

const TranscriptHarnessContext = createContext<string | undefined>(undefined);

export const TranscriptHarnessProvider = TranscriptHarnessContext.Provider;

export function useTranscriptHarness(): string | undefined {
	return useContext(TranscriptHarnessContext);
}
