import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { acpStartModes } from "@superset/chat/core";
import type { HostAgentConfig } from "@superset/host-service/settings";
import type { AppRouter } from "@superset/trpc";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import type { TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import type { ReactNode } from "react";
import {
	useAcpChatEnabled,
	useAcpChatSettled,
} from "renderer/hooks/useAcpChatEnabled";
import { useAgentChoices } from "renderer/hooks/useAgentChoices";
import { V2_AGENT_CONFIGS_QUERY_KEY } from "renderer/hooks/useAgentConfigs";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	chatPresetIdOf,
	effectiveLaunchPresetIdOf,
	launchPresetIdOf,
} from "../../utils/launchPresetIdOf";
import { useLaunchSelection } from "./useLaunchSelection";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const HOST_URL = "http://127.0.0.1:43123";

function makeAgentConfig(
	overrides: Partial<HostAgentConfig> &
		Pick<HostAgentConfig, "id" | "presetId" | "label" | "command">,
): HostAgentConfig {
	return {
		args: [],
		promptTransport: "argv",
		promptArgs: [],
		env: {},
		order: 0,
		resumeArgs: [],
		forkArgs: [],
		iconId: null,
		...overrides,
	};
}

const CUSTOM_CLAUDE = makeAgentConfig({
	id: "00000000-0000-0000-0000-0000000000c1",
	presetId: "custom",
	label: "Claude (settings)",
	command: "claude --settings ~/.config/commandclaude/settings.json",
	order: 0,
});

const CUSTOM_CODEX = makeAgentConfig({
	id: "00000000-0000-0000-0000-0000000000c2",
	presetId: "custom",
	label: "Codex (work)",
	command: "/usr/local/bin/codex",
	order: 1,
});

const CUSTOM_CODEX_WIN = makeAgentConfig({
	id: "00000000-0000-0000-0000-0000000000c3",
	presetId: "custom",
	label: "Codex (win)",
	command: "C:\\Tools\\CODEX.EXE --profile work",
	order: 2,
});

const CUSTOM_AIDER = makeAgentConfig({
	id: "00000000-0000-0000-0000-0000000000c4",
	presetId: "custom",
	label: "Aider",
	command: "aider",
	order: 3,
});

function createWrapper({
	experimentalChat,
	agentConfigs,
	cachedCatalogs = {},
}: {
	experimentalChat: boolean;
	agentConfigs: HostAgentConfig[];
	cachedCatalogs?: Record<
		string,
		{
			surface: "chat" | "terminal";
			models: { id: string; label: string }[];
			availability: "reported" | "unknown";
		}
	>;
}) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	queryClient.setQueryData(
		[...V2_AGENT_CONFIGS_QUERY_KEY, HOST_URL],
		agentConfigs,
	);
	for (const [agentId, catalog] of Object.entries(cachedCatalogs)) {
		queryClient.setQueryData(
			[
				"agent-model-catalog",
				HOST_URL,
				agentId,
				catalog.surface,
				undefined,
				undefined,
				undefined,
			],
			{
				models: catalog.models,
				availability: catalog.availability,
			},
		);
	}
	const cloudLink: TRPCLink<AppRouter> = () => () =>
		observable((observer) => {
			observer.next({ result: { data: { experimentalChat } } });
			observer.complete();
		});
	const client = cloudTrpc.createClient({ links: [cloudLink] });
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>
			<cloudTrpc.Provider client={client} queryClient={queryClient}>
				{children}
			</cloudTrpc.Provider>
		</QueryClientProvider>
	);
	return { wrapper, queryClient };
}

beforeEach(() => {
	window.localStorage.clear();
});

afterEach(() => {
	cleanup();
});

describe("useLaunchSelection", () => {
	test("discovers chat models for custom agents running claude or codex when ACP chat is enabled", async () => {
		const reportedModels = [
			{ id: "claude-opus-4-6", label: "Opus 4.6" },
			{ id: "claude-sonnet-4-6", label: "Sonnet 4.6" },
		];
		const { wrapper } = createWrapper({
			experimentalChat: true,
			agentConfigs: [
				CUSTOM_CLAUDE,
				CUSTOM_CODEX,
				CUSTOM_CODEX_WIN,
				CUSTOM_AIDER,
			],
			cachedCatalogs: {
				[CUSTOM_CLAUDE.id]: {
					surface: "chat",
					models: reportedModels,
					availability: "reported",
				},
			},
		});

		const { result } = renderHook(
			() => {
				const { agents } = useAgentChoices(HOST_URL);
				const acpChatEnabled = useAcpChatEnabled();
				const settled = useAcpChatSettled();
				const selected = agents.find((agent) => agent.id === CUSTOM_CLAUDE.id);
				const selection = useLaunchSelection({
					agents,
					selectedAgent: CUSTOM_CLAUDE.id,
					selectedPresetId: selected
						? effectiveLaunchPresetIdOf(selected, acpChatEnabled)
						: null,
					hostUrl: HOST_URL,
				});
				return { settled, selected, ...selection };
			},
			{ wrapper },
		);

		await waitFor(() => {
			expect(result.current.settled).toBe(true);
		});

		expect(result.current.selected?.launchPresetId).toBe("custom");
		expect(result.current.selected?.chatPresetId).toBe("claude");
		expect(
			acpStartModes(
				result.current.selected
					? chatPresetIdOf(result.current.selected)
					: null,
			),
		).toBeDefined();
		expect(result.current.catalogs[CUSTOM_CLAUDE.id]).toBeDefined();
		expect(
			JSON.parse(result.current.catalogs[CUSTOM_CLAUDE.id]?.key ?? "[]"),
		).toEqual([
			"agent-model-catalog",
			HOST_URL,
			CUSTOM_CLAUDE.id,
			"chat",
			null,
			null,
			null,
		]);
		expect(result.current.catalogs[CUSTOM_CODEX.id]).toBeDefined();
		expect(result.current.catalogs[CUSTOM_CODEX_WIN.id]).toBeDefined();
		expect(result.current.catalogs[CUSTOM_AIDER.id]).toBeUndefined();
		expect(result.current.selection.models?.map((m) => m.id)).toEqual([
			"claude-opus-4-6",
			"claude-sonnet-4-6",
		]);
		expect(result.current.launchModel).toBe("claude-opus-4-6");
	});

	test("keeps custom claude agents out of terminal model discovery when ACP chat is disabled", async () => {
		const { wrapper } = createWrapper({
			experimentalChat: false,
			agentConfigs: [CUSTOM_CLAUDE],
		});

		const { result } = renderHook(
			() => {
				const { agents } = useAgentChoices(HOST_URL);
				const acpChatEnabled = useAcpChatEnabled();
				const settled = useAcpChatSettled();
				const selected = agents.find((agent) => agent.id === CUSTOM_CLAUDE.id);
				const selection = useLaunchSelection({
					agents,
					selectedAgent: CUSTOM_CLAUDE.id,
					selectedPresetId: selected
						? effectiveLaunchPresetIdOf(selected, acpChatEnabled)
						: null,
					hostUrl: HOST_URL,
				});
				return { settled, selected, ...selection };
			},
			{ wrapper },
		);

		await waitFor(() => {
			expect(result.current.settled).toBe(true);
		});

		expect(
			result.current.selected
				? launchPresetIdOf(result.current.selected)
				: null,
		).toBe("custom");
		expect(result.current.catalogs[CUSTOM_CLAUDE.id]).toBeUndefined();
		expect(result.current.selection.models).toBeUndefined();
		expect(result.current.launchModel).toBeNull();
	});
});
