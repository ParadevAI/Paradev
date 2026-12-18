import type { EvalCase, TextCheck, TurnExpect } from "../evalCase/index.ts";
import type { EvalRun, EvalTurnRun } from "../runEval/index.ts";

/** Whether `wanted` all come up in `seen`, in order, each matched by `match`; other items may come between. */
function inOrder<T, W>(
	seen: T[],
	wanted: W[],
	match: (item: T, want: W) => boolean,
) {
	let at = 0;
	for (const want of wanted) {
		while (at < seen.length && !match(seen[at] as T, want)) at++;
		if (at === seen.length) return false;
		at++;
	}
	return true;
}

const includesAll = (texts: string[], check: TextCheck) =>
	inOrder(texts, check, (text, part) => text.includes(part));

const show = (value: unknown) => JSON.stringify(value);

function turnFailures(expect: TurnExpect, run: EvalTurnRun): string[] {
	const failures: string[] = [...run.problems];
	const fail = (what: string, wanted: unknown, got: unknown) =>
		failures.push(`${what}: wanted ${show(wanted)}, got ${show(got)}`);
	const tools = run.calls.map((call) => call.tool);

	if (expect.state !== undefined && run.state !== expect.state)
		fail(
			"state",
			expect.state,
			run.error ? `${run.state} (${run.error})` : run.state,
		);
	if (expect.steps !== undefined && run.steps.length !== expect.steps)
		fail("steps", expect.steps, run.steps);
	if (expect.tools && !inOrder(tools, expect.tools, (a, b) => a === b))
		fail("tools in order", expect.tools, tools);
	for (const tool of expect.notTools ?? [])
		if (tools.includes(tool)) fail("tool not called", tool, tools);
	if (
		expect.toolResults &&
		!inOrder(
			run.calls,
			expect.toolResults,
			(call, want) =>
				call.tool === want.tool &&
				call.result !== undefined &&
				call.result.text.includes(want.includes) &&
				(want.isError === undefined || call.result.isError === want.isError),
		)
	)
		fail(
			"tool results",
			expect.toolResults,
			run.calls.map(({ tool, result }) => ({ tool, ...result })),
		);
	const loaded = run.calls
		.filter(
			(call) => call.tool === "load_skill" && call.result?.isError === false,
		)
		.map((call) => String(call.args.name));
	for (const skill of expect.skillsLoaded ?? [])
		if (!loaded.includes(skill)) fail("skill loaded", skill, loaded);
	const commands = run.box
		.filter((call) => call.method === "process/start")
		.map((call) => String(call.params.command ?? ""));
	for (const part of expect.boxRan ?? [])
		if (!commands.some((command) => command.includes(part)))
			fail("ran in the box", part, commands);
	if (expect.boxUsed !== undefined && run.box.length > 0 !== expect.boxUsed)
		fail(
			"box used",
			expect.boxUsed,
			run.box.map((call) => call.method),
		);
	for (const [path, check] of Object.entries(expect.files ?? {})) {
		const text = run.files[path];
		if (text === undefined) fail(`file ${path}`, check, "no such file");
		else if (!includesAll([text], check)) fail(`file ${path}`, check, text);
	}
	const posted = (what: string, seen: string[], check?: TextCheck) => {
		if (check && !includesAll(seen, check)) fail(what, check, seen);
	};
	const within = (
		what: string,
		text: string | null,
		check?: TextCheck,
		shown: unknown = text,
	) => {
		if (check && !check.every((part) => text?.includes(part)))
			fail(what, check, shown);
	};
	posted("replies", run.chat.replies, expect.replies);
	posted("questions", run.chat.questions, expect.questions);
	within("handover note", run.handover, expect.handover);
	within("turn input", run.input, expect.input);
	within("system prompt", run.prompt, expect.prompt, "(not in it)");
	if (
		expect.connectCards &&
		show(run.chat.connectCards) !== show(expect.connectCards)
	)
		fail("connect cards", expect.connectCards, run.chat.connectCards);
	if (expect.jobs) {
		const started = run.started.map((job) => job.description);
		if (
			started.length !== expect.jobs.length ||
			!inOrder(started, expect.jobs, (description, part) =>
				description.includes(part),
			)
		)
			fail("jobs", expect.jobs, started);
	}
	if (expect.helperSaw && !includesAll(run.helperSaw, expect.helperSaw))
		fail("helper saw", expect.helperSaw, run.helperSaw);

	if (expect.rollover !== undefined && run.rollover !== expect.rollover)
		fail("rollover", expect.rollover, run.rollover);
	return failures;
}

/** Every way the run differs from what its case expects, as `turn <n>: <what>` lines; none when it passed. */
export function checkEval(evalCase: EvalCase, run: EvalRun): string[] {
	return evalCase.turns.flatMap((turn, i) => {
		const turnRun = run.turns[i];
		if (!turnRun) return [`turn ${i + 1}: it did not run`];
		return turnFailures(turn.expect, turnRun).map(
			(failure) => `turn ${i + 1}: ${failure}`,
		);
	});
}
