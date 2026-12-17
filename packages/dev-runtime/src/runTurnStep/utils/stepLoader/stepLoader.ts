import { DefaultResourceLoader } from "@superset_sh/harness/embed";

/** A system prompt that is ours, read live: the preamble opens it and the sections follow. */
export class StepLoader extends DefaultResourceLoader {
	constructor(
		options: ConstructorParameters<typeof DefaultResourceLoader>[0],
		private readonly prompt: {
			preamble: () => string;
			sections: () => string[];
		},
	) {
		super(options);
	}

	override getSystemPrompt() {
		return this.prompt.preamble();
	}

	override getAppendSystemPrompt() {
		return this.prompt.sections();
	}
}
