import { expect, test } from "bun:test";
import { isUsageLimitMessage } from "./envelope";

test("usage and spend refusals read as a usage limit; rate limits and other errors do not", () => {
	for (const message of [
		"You've hit your usage limit.",
		"Claude AI usage limit reached|1794450000",
		"You have reached your specified workspace API usage limits.",
		"You've hit your org's monthly spend limit",
		"Spend limit exceeded",
		"You exceeded your current quota, please check your plan.",
		"Your credit balance is too low to access the Anthropic API.",
		"Internal error: API Error: Request rejected (429) · Usage credits are required for this model.",
		'402 {"type":"error","error":{"type":"billing_error","message":"You have used your $20 of pdev for this month. It starts again on January 1."}}',
		"This workspace has used its monthly budget of $500.",
		"You have used your monthly limit of $50. Ask an admin of your organization to raise it.",
		"Your workspace is out of credits. Add credits to continue.",
		"You hit your spend cap set in your workspace. Increase your spend cap to continue.",
		"Your API organization has reached its spend limit.",
		"Internal error: You've reached the spend limit for this model. Switch models to keep going.",
		"Internal error: You've reached the usage limit your ChatGPT workspace admin set for you.",
		'402 {"type":"error","error":{"type":"billing_error","message":"Today\'s usage limit for Devs is reached. It resets at 00:00 UTC."}}',
		"Your AI credits balance is too low to continue.",
		"You have exhausted your daily quota on this model.",
	]) {
		expect(isUsageLimitMessage(message)).toBe(true);
	}
	for (const message of [
		"Rate limit exceeded. Try again in 20s.",
		"You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.",
		"acp agent exited (code 1)",
		"prompt is too long",
		"The response does not include usage data",
		"You've hit your Fable limit · resets 2pm",
		"Selected model is at capacity. Please try a different model.",
		"exceeded retry limit, last status: 429 Too Many Requests",
		"Process has used its limit of 3 retries",
		"Error: worker reached the usage limit for concurrent jobs",
		"Request failed: concurrency usage limit for this key is reached",
		"tool exhausted your retry quota",
	]) {
		expect(isUsageLimitMessage(message)).toBe(false);
	}
});
