import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { ReactNode } from "react";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { useLaunchSelection } from "./useLaunchSelection";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOST_URL = "http://127.0.0.1:1";
const BUILT_IN: AgentSelectAgent = {
	id: "built-in",
	label: "Claude",
	presetId: "claude",
	launchPresetId: "claude",
	chatPresetId: "claude",
};
const CUSTOM: AgentSelectAgent = {
	id: "custom-claude",
	label: "Command Claude",
	presetId: "custom",
	launchPresetId: "custom",
	chatPresetId: "claude",
};

function renderSelection(experimentalChat: boolean) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const seed = (agent: string, models: string[], runs: string) =>
		queryClient.setQueryData(
			[
				"agent-model-catalog",
				HOST_URL,
				agent,
				"chat",
				undefined,
				undefined,
				undefined,
			],
			{
				models: models.map((id) => ({ id, label: id })),
				defaultModel: { id: runs, label: runs },
				availability: "reported",
			},
		);
	seed(BUILT_IN.id, ["opus", "sonnet"], "sonnet");
	seed(CUSTOM.id, ["opus", "cmd/glm", "cmd/kimi"], "cmd/glm");
	const link: TRPCLink<AppRouter> = () => () =>
		observable((observer) => {
			observer.next({ result: { data: { experimentalChat } } });
			observer.complete();
		});
	const client = cloudTrpc.createClient({ links: [link] });
	return renderHook(
		({ selectedAgent }) =>
			useLaunchSelection({
				agents: [BUILT_IN, CUSTOM],
				selectedAgent,
				hostUrl: HOST_URL,
			}),
		{
			initialProps: { selectedAgent: CUSTOM.id },
			wrapper: ({ children }: { children: ReactNode }) => (
				<cloudTrpc.Provider client={client} queryClient={queryClient}>
					<QueryClientProvider client={queryClient}>
						{children}
					</QueryClientProvider>
				</cloudTrpc.Provider>
			),
		},
	);
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("useLaunchSelection for a custom agent that runs claude", () => {
	test("offers the models its own chat reports", async () => {
		const { result } = renderSelection(true);
		await waitFor(() =>
			expect(result.current.selection.models?.map(({ id }) => id)).toEqual([
				"opus",
				"cmd/glm",
				"cmd/kimi",
			]),
		);
	});

	test("starts on the model the agent's own args select", async () => {
		const { result } = renderSelection(true);
		await waitFor(() => expect(result.current.launchModel).toBe("cmd/glm"));
	});

	test("does not change the model saved for the built-in agent", async () => {
		const { result, rerender } = renderSelection(true);
		await waitFor(() => expect(result.current.launchModel).toBe("cmd/glm"));
		act(() => result.current.setModel("cmd/kimi"));
		expect(result.current.launchModel).toBe("cmd/kimi");
		rerender({ selectedAgent: BUILT_IN.id });
		expect(result.current.launchModel).toBe("opus");
	});

	test("offers no models when agents open in a terminal", async () => {
		const { result } = renderSelection(false);
		const modelsOf = (id: string) =>
			result.current.choices.find(({ presetId }) => presetId === id)?.models;
		await waitFor(() => expect(modelsOf(BUILT_IN.id)).not.toEqual([]));
		expect(modelsOf(CUSTOM.id)).toEqual([]);
		expect(result.current.selection.models).toBeUndefined();
	});
});
