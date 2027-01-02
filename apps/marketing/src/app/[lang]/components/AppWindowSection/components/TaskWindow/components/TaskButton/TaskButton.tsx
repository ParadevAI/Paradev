import { useLingui } from "@lingui/react/macro";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import { WORKSPACE_STATE_LABELS } from "@/lib/workspace-states";
import type { Task } from "../../constants";

interface TaskButtonProps {
	task: Task;
	isSelected: boolean;
	onSelect: () => void;
}

export function TaskButton({ task, isSelected, onSelect }: TaskButtonProps) {
	const { t } = useLingui();

	return (
		<button
			type="button"
			aria-pressed={isSelected}
			onClick={onSelect}
			className="flex items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-brand aria-pressed:bg-foreground/10"
		>
			<span className="mt-1">
				<StateGlyph state={task.state} />
			</span>
			<span>
				<span className="block text-foreground">{task.name}</span>
				<span className="mt-1 flex items-center gap-2 text-muted-foreground">
					<AgentLogo agent={task.agent} />
					{task.agentName} · {t(WORKSPACE_STATE_LABELS[task.state])}
				</span>
			</span>
		</button>
	);
}
