import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createAgentSession,
	SessionManager,
	SettingsManager,
} from "@superset_sh/harness/embed";
import type { AssistantMessage } from "@superset_sh/harness/embed/ai";
import { HANDOVER_REQUEST } from "../../rollover/index.ts";
import type { TurnStepModel } from "../runTurnStep.ts";
import { StepLoader } from "../utils/stepLoader/index.ts";
import { type ModelUsage, stepUsage } from "../utils/stepUsage/index.ts";

const textOf = (message: AssistantMessage) =>
	message.content
		.flatMap((part) => (part.type === "text" ? [part.text] : []))
		.join("")
		.trim();

/**
 * The note a closing session writes for the next one: the session, as its log holds it, is asked HANDOVER_REQUEST
 * with no tools. Nothing is written to the log: the session is archived next. Null when the model gave no note.
 */
export async function writeHandoverNote(input: {
	sessionId: string;
	entries: unknown[];
	model: TurnStepModel;
	prompt: { preamble: () => string; sections: () => string[] };
}): Promise<{ note: string | null; models: ModelUsage[] }> {
	const workDir = mkdtempSync(join(tmpdir(), "dev-handover-"));
	try {
		const sessionManager = SessionManager.inMemory(
			workDir,
			{ id: input.sessionId },
			input.entries as never,
		);
		const before = sessionManager.getEntries().length;
		const settingsManager = SettingsManager.inMemory();
		const resourceLoader = new StepLoader(
			{
				cwd: workDir,
				agentDir: workDir,
				settingsManager,
				noExtensions: true,
				noSkills: true,
				noPromptTemplates: true,
				noThemes: true,
				noContextFiles: true,
			},
			input.prompt,
		);
		await resourceLoader.reload();
		const { session } = await createAgentSession({
			cwd: workDir,
			agentDir: workDir,
			model: input.model.model,
			modelRuntime: input.model.runtime,
			resourceLoader,
			sessionManager,
			settingsManager,
			tools: [],
		});
		try {
			await session.prompt(HANDOVER_REQUEST);
		} finally {
			session.dispose();
		}
		const models = stepUsage(sessionManager.getEntries().slice(before));
		const last = [...session.messages]
			.reverse()
			.find(
				(message): message is AssistantMessage => message.role === "assistant",
			);
		const note =
			last && last.stopReason !== "error" && last.stopReason !== "aborted"
				? textOf(last)
				: "";
		return { note: note || null, models };
	} finally {
		rmSync(workDir, { recursive: true, force: true });
	}
}
