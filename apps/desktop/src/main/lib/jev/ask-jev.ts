import { z } from "zod";
import { buildJevQuestions, buildJevState } from "./jev-questions";
import type { JevAnswers, JevCommand } from "./jev-types";

const JEV_URL = "https://api.typesafe.ai/v1/systemone";
const JEV_MODEL = "jev-latest";
const JEV_TIMEOUT_MS = 8000;

const responseSchema = z.object({
	answers: z.record(
		z.string(),
		z
			.object({
				noul: z.number().optional(),
				choice: z.string().optional(),
				probabilities: z.record(z.string(), z.number()).optional(),
			})
			.passthrough(),
	),
});

export class JevKeyRejectedError extends Error {}

export async function askJev(
	key: string,
	input: JevCommand,
): Promise<JevAnswers> {
	const response = await fetch(JEV_URL, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${key}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			model: JEV_MODEL,
			state: buildJevState(input),
			questions: buildJevQuestions(input),
		}),
		signal: AbortSignal.timeout(JEV_TIMEOUT_MS),
	});
	if (response.status === 401 || response.status === 403) {
		throw new JevKeyRejectedError("TypeSafe rejected the key");
	}
	if (!response.ok) {
		throw new Error(`Jev answered with HTTP ${response.status}`);
	}
	return responseSchema.parse(await response.json()).answers;
}
