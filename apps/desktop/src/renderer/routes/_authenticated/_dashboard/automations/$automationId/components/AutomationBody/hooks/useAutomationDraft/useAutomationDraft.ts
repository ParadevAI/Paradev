import {
	type DraftTrigger,
	describeTriggerProblems,
	summarizeTriggerProblems,
} from "@superset/shared/automation-triggers";
import type { MachineSize } from "@superset/shared/billing";
import { useMemo, useRef, useState } from "react";

export interface AutomationDraft {
	name: string;
	prompt: string;
	agent: string;
	model: string | null;
	targetHostId: string | null;
	v2ProjectId: string | null;
	v2WorkspaceId: string | null;
	cloudWorkspaceId: string | null;
	environmentId: string | null;
	machineSize: MachineSize | null;
	tags: string[];
	continueAgentSession: boolean;
	reuseWorkspace: boolean;
	triggers: DraftTrigger[];
}

/**
 * One draft for the whole automation, saved on request.
 *
 * The trigger set is why nothing here autosaves: a trigger is invalid the
 * moment it is added, and the API rejects the whole set — so a new row would
 * be saved, refused, and dropped on the next render.
 */
export function useAutomationDraft(
	saved: AutomationDraft,
	commit: (patch: Partial<AutomationDraft>) => undefined | Promise<unknown>,
	knownConnectionIds?: readonly string[],
) {
	const editRevision = useRef(0);
	const [edits, setEdits] = useState<Partial<AutomationDraft> | null>(null);
	const [pending, setPending] = useState<AutomationDraft | null>(null);
	const [submitted, setSubmitted] = useState(false);
	const draft = { ...(pending ?? saved), ...edits };
	const saving = pending !== null;
	const dirty = saving || edits !== null;

	const problems = useMemo(
		() => describeTriggerProblems(draft.triggers, { knownConnectionIds }),
		[draft.triggers, knownConnectionIds],
	);

	const standingProblems = useMemo(
		() => problems.filter((problem) => problem.field === "connectionId"),
		[problems],
	);
	const visible = submitted ? problems : standingProblems;

	const edit = (patch: Partial<AutomationDraft>) => {
		editRevision.current += 1;
		setEdits((current) => ({
			...current,
			...(patch.agent !== undefined &&
			patch.agent !== (current?.agent ?? draft.agent)
				? { model: null }
				: {}),
			...patch,
		}));
	};

	const save = async () => {
		setSubmitted(true);
		if (problems.length > 0 || saving || !edits) return false;
		const revision = editRevision.current;
		setPending(draft);
		setEdits(null);
		try {
			await commit(edits);
			setSubmitted(false);
			return editRevision.current === revision;
		} catch {
			// The page holds the only copy of these edits; the mutation already
			// reported why it failed.
			setEdits((current) => ({ ...edits, ...current }));
			return false;
		} finally {
			setPending(null);
		}
	};

	return {
		draft,
		dirty,
		promptEdited: edits?.prompt !== undefined,
		saving,
		// Every trigger is incomplete the instant it is added, so complaints wait
		// for a save attempt rather than landing before the work.
		shownProblems: visible,
		banner: summarizeTriggerProblems(visible),
		edit,
		editTriggers: (triggers: DraftTrigger[]) => edit({ triggers }),
		save,
		discard: () => {
			setEdits(null);
			setSubmitted(false);
		},
	};
}
