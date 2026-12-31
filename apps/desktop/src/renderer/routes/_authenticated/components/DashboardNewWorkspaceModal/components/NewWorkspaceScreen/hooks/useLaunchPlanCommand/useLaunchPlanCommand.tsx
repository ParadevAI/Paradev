import { useLingui } from "@lingui/react/macro";
import type { PromptInputCommand } from "@superset/chat-ui/PromptInput";
import { COMPANY } from "@superset/shared/constants";
import { toast } from "@superset/ui/sonner";
import { NotebookPen, Undo2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";

const TYPED_COMMAND = /^\/(plan|default)(?=\s|$)/i;

export type TypedLaunchCommand = "not-command" | "ran" | "kept";

export function parseLaunchCommand(
	text: string,
): { name: "plan" | "default"; hasArgs: boolean } | null {
	const trimmed = text.trim();
	const match = TYPED_COMMAND.exec(trimmed);
	if (!match) return null;
	return {
		name: match[1]?.toLowerCase() === "plan" ? "plan" : "default",
		hasArgs: trimmed.length > match[0].length,
	};
}

/** Plan mode for one launch: `scope` changes when the draft resets or the agent changes. */
export function useLaunchPlanCommand({
	available,
	scope,
}: {
	available: boolean;
	scope: string;
}): {
	planning: boolean;
	setPlanning: (on: boolean) => void;
	commands: PromptInputCommand[];
	runTyped: (text: string, withAttachments: boolean) => TypedLaunchCommand;
} {
	const { t } = useLingui();
	const [planScope, setPlanScope] = useState<string | null>(null);
	if (planScope !== null && planScope !== scope) setPlanScope(null);
	const planning = available && planScope === scope;
	const setPlanning = useCallback(
		(on: boolean) => setPlanScope(on ? scope : null),
		[scope],
	);

	const commands = useMemo<PromptInputCommand[]>(() => {
		if (!available) return [];
		const Icon = planning ? Undo2 : NotebookPen;
		const name = planning ? "default" : "plan";
		return [
			{
				id: `app:${name}`,
				title: `/${name}`,
				icon: <Icon className="size-3.5" />,
				group: COMPANY.NAME,
				description: planning
					? t({ message: "Leave plan mode" })
					: t({ message: "Read and plan without changing anything" }),
				onSelect: () => setPlanning(!planning),
			},
		];
	}, [available, planning, setPlanning, t]);

	const runTyped = useCallback(
		(text: string, withAttachments: boolean): TypedLaunchCommand => {
			const typed = available ? parseLaunchCommand(text) : null;
			if (!typed) return "not-command";
			const { name } = typed;
			if (withAttachments) {
				toast.error(t({ message: `/${name} doesn't take attachments` }));
				return "kept";
			}
			if (typed.hasArgs) {
				toast.error(t({ message: `/${name} doesn't take arguments` }));
				return "kept";
			}
			setPlanning(name === "plan");
			return "ran";
		},
		[available, setPlanning, t],
	);

	return { planning, setPlanning, commands, runTyped };
}
