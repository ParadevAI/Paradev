import type { authClient } from "@superset/auth/client";
import { createContext, useContext } from "react";

export type StorySession = typeof authClient.$Infer.Session;

export type StoryTrpcAnswer = unknown | ((input: unknown) => unknown);

export interface WebStoryParameters {
	pathname?: string;
	searchParams?: Record<string, string>;
	params?: Record<string, string>;
	session?: StorySession | null;
	trpc?: Record<string, StoryTrpcAnswer>;
}

export const WebStoryContext = createContext<WebStoryParameters>({});

export function useWebStory(): WebStoryParameters {
	return useContext(WebStoryContext);
}

export function webParameters(parameters: WebStoryParameters): {
	web: WebStoryParameters;
} {
	return { web: parameters };
}
