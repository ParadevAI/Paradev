import { isRunningTask, runningBackgroundTasks } from "@superset/chat/core";
import type { BackgroundTask } from "@superset/chat/protocol";

export type AgentWork = {
	key: string;
	kind: "subagent" | "shell";
	name: string;
	step?: string;
	startedAtMs: number;
	terminalId: string;
	taskId: string;
	sessionId?: string;
	agentSessionId?: string;
	canStop: boolean;
	canBackground: boolean;
	nested: number;
};

export type AgentBinding = {
	terminalId: string;
	chatSessionId?: string;
	agentSessionId?: string;
	endedAt?: number | null;
	backgroundTasks?: readonly BackgroundTask[];
	subagents?: readonly { id: string; agentType?: string; startedAt: number }[];
};

export function collectSessionWork(
	backgroundTasks: readonly BackgroundTask[] | undefined,
	owner: { terminalId: string; sessionId: string },
): AgentWork[] {
	return runningBackgroundTasks(backgroundTasks).map(({ task, nested }) => ({
		key: `${owner.terminalId}:${task.id}`,
		kind: task.kind === "subagent" ? "subagent" : "shell",
		name: task.name,
		...(task.detail ? { step: task.detail } : {}),
		startedAtMs: task.startedAtMs,
		terminalId: owner.terminalId,
		taskId: task.id,
		sessionId: owner.sessionId,
		canStop: task.canStop,
		canBackground: task.canBackground === true,
		nested,
	}));
}

function terminalWork(binding: AgentBinding): AgentWork[] {
	return (binding.subagents ?? []).map((subagent) => ({
		key: `${binding.terminalId}:${subagent.id}`,
		kind: "subagent",
		name: subagent.agentType ?? "",
		startedAtMs: subagent.startedAt,
		terminalId: binding.terminalId,
		taskId: subagent.id,
		...(binding.agentSessionId
			? { agentSessionId: binding.agentSessionId }
			: {}),
		canStop: false,
		canBackground: false,
		nested: 0,
	}));
}

const runningSubagentKeys = (binding: AgentBinding): string[] =>
	binding.chatSessionId
		? (binding.backgroundTasks ?? [])
				.filter((task) => task.kind === "subagent" && isRunningTask(task))
				.map((task) => `${binding.terminalId}:${task.id}`)
		: (binding.subagents ?? []).map(
				(subagent) => `${binding.terminalId}:${subagent.id}`,
			);

export function collectAgentWork(bindings: Iterable<AgentBinding>): {
	subagents: AgentWork[];
	shells: AgentWork[];
	runningKeys: ReadonlySet<string>;
} {
	const live = [...bindings].filter((binding) => !binding.endedAt);
	const work = live
		.flatMap((binding) =>
			binding.chatSessionId
				? collectSessionWork(binding.backgroundTasks, {
						terminalId: binding.terminalId,
						sessionId: binding.chatSessionId,
					})
				: terminalWork(binding),
		)
		.sort((a, b) => a.startedAtMs - b.startedAtMs);
	return {
		subagents: work.filter((item) => item.kind === "subagent"),
		shells: work.filter((item) => item.kind === "shell"),
		runningKeys: new Set(live.flatMap(runningSubagentKeys)),
	};
}
