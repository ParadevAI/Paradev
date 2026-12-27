import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const source = readFileSync(
	new URL("./SpeechSegments.swift", import.meta.url),
	"utf8",
);

describe.skipIf(!Bun.which("swift"))("dictation across pauses", () => {
	test.each([
		[
			"en",
			[
				[0, "One."],
				[2, "Two."],
				[4, "Three."],
			],
			"One. Two. Three.",
		],
		[
			"en",
			[
				[0, "One."],
				[2, "Two."],
				[2, "Two."],
			],
			"One. Two.",
		],
		[
			"en",
			[
				[0, "Again."],
				[2, "Again."],
			],
			"Again. Again.",
		],
		[
			"en",
			[
				[0, "One."],
				[0, ""],
			],
			"One.",
		],
		[
			"en",
			[
				[0, "One."],
				[2, " Two."],
			],
			"One. Two.",
		],
		[
			"zh",
			[
				[0, "你好"],
				[2, "世界"],
			],
			"你好世界",
		],
		[
			"ja",
			[
				[0, "おはよう"],
				[2, "ございます"],
			],
			"おはようございます",
		],
	] as const)("%s segments %j produce %s", (language, results, expected) => {
		const args = results.flatMap(([start, text]) => [String(start), text]);
		const output = execFileSync("swift", ["-", language, ...args], {
			input: `${source}
var args = CommandLine.arguments.dropFirst()
var segments = SpeechSegments(languageCode: args.removeFirst())
while !args.isEmpty {
	let start = Double(args.removeFirst())
	let text = args.removeFirst()
	let result = segments.add(text, start: start, isFinal: args.isEmpty)
	if args.isEmpty { print(result ?? "") } else { precondition(result == nil) }
}
`,
			encoding: "utf8",
		});
		expect(output.trimEnd()).toBe(expected);
	});
});
