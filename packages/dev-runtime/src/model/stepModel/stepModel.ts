import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelRuntime } from "@superset_sh/harness/embed";
import {
	type FauxResponseStep,
	fauxAssistantMessage,
	fauxProvider,
	fauxToolCall,
	isContextOverflow,
} from "@superset_sh/harness/embed/ai";
import { HANDOVER_REQUEST } from "../../rollover/index.ts";
import type { TurnStepModel } from "../../runTurnStep/runTurnStep.ts";
import {
	DEFAULT_MODEL,
	GATEWAY,
	type RouterTiers,
} from "../defaults/defaults.ts";
import { AUTO, routerModel } from "../modelRouter/modelRouter.ts";
import { devModelSteps } from "../sessionModel/sessionModel.ts";

/**
 * A turn's step answers itself: asks `ask(prompt)` when it gives a question, else posts `updates` updates, one per
 * tool round, then replies with `reply(prompt)`. An `## Events` turn reports each event as acted and ends with
 * `events(prompt)`.
 */
export interface StepScript {
	reply: (prompt: string) => string;
	events?: (prompt: string) => string;
	updates?: number;
	ask?: (prompt: string) => string | undefined;
	/** The note it writes when its session is closed for a fresh one. */
	handover?: string;
}

export interface StepModelConfig {
	/** Gateway model id, or `auto` to route each turn between `tiers`. */
	modelId?: string;
	tiers: RouterTiers;
	/** The AI Gateway key. Null with a `script`. */
	gatewayKey: string | null;
	/** No network and no tokens: a scripted model. */
	script?: StepScript;
	/** No network and no tokens: the keyless dev model, which runs tools. Its app files go under `agentDir`. */
	faux?: { agentDir: string };
	log?: (line: string) => void;
}

type FauxContext = Parameters<
	Extract<FauxResponseStep, (...args: never[]) => unknown>
>[0];

const STEP_NOTES = ["(The last step of this turn", "This session stopped"];

const textOf = (content: unknown) =>
	typeof content === "string"
		? content
		: Array.isArray(content)
			? content
					.map((c: { type: string; text?: string }) =>
						c.type === "text" ? c.text : "",
					)
					.join("")
			: "";

function scripted(script: StepScript, context: FauxContext) {
	const messages = context.messages;
	let start = messages.length - 1;
	while (
		start >= 0 &&
		(messages[start]!.role !== "user" ||
			STEP_NOTES.some((note) =>
				textOf(messages[start]!.content).startsWith(note),
			))
	)
		start--;
	const prompt = start >= 0 ? textOf(messages[start]!.content) : "";
	if (prompt === HANDOVER_REQUEST)
		return fauxAssistantMessage(script.handover ?? "Handover: nothing open.");
	const calls = messages
		.slice(start + 1)
		.flatMap((m) =>
			m.role === "assistant"
				? m.content.flatMap((c) => (c.type === "toolCall" ? [c.name] : []))
				: [],
		);
	if (calls.includes("reply")) return fauxAssistantMessage("");
	const question = calls.length === 0 ? script.ask?.(prompt) : undefined;
	if (question)
		return fauxAssistantMessage(
			[
				fauxToolCall("question", {
					questions: [
						{ question, options: [{ label: "Yes" }, { label: "No" }] },
					],
				}),
			],
			{ stopReason: "toolUse" },
		);
	if (script.events && prompt.startsWith("## Events")) {
		if (calls.includes("report_events"))
			return fauxAssistantMessage(script.events(prompt));
		const numbers = [...prompt.matchAll(/^### (\d+)\. /gm)].map(([, n]) =>
			Number(n),
		);
		return fauxAssistantMessage(
			[
				fauxToolCall("report_events", {
					events: numbers.map((event) => ({
						event,
						action: "acted",
						note: "Done",
					})),
				}),
			],
			{ stopReason: "toolUse" },
		);
	}
	const updates = calls.filter((name) => name === "send_update").length;
	if (updates < (script.updates ?? 0))
		return fauxAssistantMessage(
			[fauxToolCall("send_update", { text: `Working (${updates + 1})` })],
			{ stopReason: "toolUse" },
		);
	return fauxAssistantMessage(
		[fauxToolCall("reply", { text: script.reply(prompt) })],
		{ stopReason: "toolUse" },
	);
}

/**
 * The model of a turn's step in the API, on the embed's pi, so the step loads one copy of pi. It calls the AI
 * Gateway with the API's key; the step meters what it spent.
 */
export async function createStepModel(
	config: StepModelConfig,
): Promise<TurnStepModel> {
	const runtime = await ModelRuntime.create({
		authPath: join(tmpdir(), "dev-step", "auth.json"),
		modelsPath: null,
		refreshOnCreate: false,
	});
	const { script } = config;
	if (script) {
		const faux = fauxProvider();
		const step: FauxResponseStep = (context) => {
			faux.appendResponses([step]);
			return scripted(script, context);
		};
		faux.setResponses([step]);
		runtime.registerNativeProvider(faux.provider);
		return { runtime, model: faux.getModel() };
	}
	if (config.faux) {
		const faux = fauxProvider();
		faux.setResponses([
			devModelSteps(
				config.faux.agentDir,
				faux.appendResponses as never,
			) as FauxResponseStep,
		]);
		runtime.registerNativeProvider(faux.provider);
		return { runtime, model: faux.getModel() };
	}
	if (!config.gatewayKey) throw new Error("No model key is configured");
	await runtime.setRuntimeApiKey(GATEWAY, config.gatewayKey);
	if (config.modelId === AUTO) {
		runtime.registerVirtualModel(
			routerModel({
				tiers: config.tiers,
				model: (id) => runtime.getModel(GATEWAY, id),
				classify: null,
				isContextOverflow,
				log: config.log,
			}) as never,
		);
		return { runtime, model: runtime.getModel("dev", AUTO)! };
	}
	const model = runtime.getModel(GATEWAY, config.modelId ?? DEFAULT_MODEL);
	if (!model) throw new Error(`Unknown gateway model ${config.modelId}`);
	return { runtime, model };
}
