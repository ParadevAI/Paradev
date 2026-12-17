import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelRuntime } from "@superset_sh/harness/embed";
import {
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxToolCall,
} from "@superset_sh/harness/embed/ai";
import type { TurnStepModel } from "../../runTurnStep/index.ts";
import type { EvalTurn, ScriptedReply } from "../evalCase/index.ts";

/** Where an eval's model comes from: the scripted one now; a real one later, which ignores the case's scripts. */
export interface EvalModel {
	/** The model a turn's steps run on. */
	turn(turn: EvalTurn): TurnStepModel;
	/** The model a closing session writes its handover note with, after `turn`. */
	handover(turn: EvalTurn): TurnStepModel;
	/** What is wrong with how the model was used in the turn, e.g. scripted answers left unused. */
	problems(turn: EvalTurn): string[];
	close(): void;
}

function answer(reply: ScriptedReply) {
	const parts = [
		...(reply.text ? [fauxText(reply.text)] : []),
		...(reply.calls ?? []).map((call) =>
			fauxToolCall(call.tool, call.args as Parameters<typeof fauxToolCall>[1]),
		),
	];
	return fauxAssistantMessage(parts, {
		stopReason: reply.calls?.length ? "toolUse" : "stop",
	});
}

/** The case's own answers, in order: no network and no tokens. */
export async function scriptedModel(): Promise<EvalModel> {
	const dir = mkdtempSync(join(tmpdir(), "dev-eval-model-"));
	const runtime = await ModelRuntime.create({
		authPath: join(dir, "auth.json"),
		modelsPath: null,
		refreshOnCreate: false,
	});
	const faux = fauxProvider();
	runtime.registerNativeProvider(faux.provider);
	const model = { runtime, model: faux.getModel() };
	const left = () => faux.getPendingResponseCount();
	return {
		turn(turn) {
			faux.setResponses(turn.model.map(answer));
			return model;
		},
		handover(turn) {
			faux.setResponses(
				turn.handover === undefined ? [] : [answer({ text: turn.handover })],
			);
			return model;
		},
		problems() {
			return left() > 0
				? [
						`${left()} scripted answer(s) were not used: the turn ended early, or the script is out of step`,
					]
				: [];
		},
		close() {
			rmSync(dir, { recursive: true, force: true });
		},
	};
}
