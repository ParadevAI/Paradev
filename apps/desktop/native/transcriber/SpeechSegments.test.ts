import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const source = readFileSync(
	new URL("./SpeechSegments.swift", import.meta.url),
	"utf8",
);

describe.skipIf(!Bun.which("swift"))("dictation across pauses", () => {
	test.each([
		["en", ["One.", "Two.", "Three."], "One. Two. Three."],
		["en", ["One.", ""], "One."],
		["en", ["One.", " Two."], "One. Two."],
		["zh", ["你好", "世界"], "你好世界"],
		["ja", ["おはよう", "ございます"], "おはようございます"],
	] as const)("%s segments %j produce %s", (language, results, expected) => {
		const output = execFileSync("swift", ["-", language, ...results], {
			input: `${source}
let args = CommandLine.arguments.dropFirst()
var segments = SpeechSegments(languageCode: args.first)
for text in args.dropFirst().dropLast() {
	precondition(segments.add(text, isFinal: false) == nil)
}
print(segments.add(args.last!, isFinal: true) ?? "")
`,
			encoding: "utf8",
		});
		expect(output.trimEnd()).toBe(expected);
	});
});
