import { expect, test } from "bun:test";
import { resolveMentions, writeMentionTokens } from "./roster";

const goa = { id: "11111111-1111-4111-8111-111111111111", name: "Goa" };
const trip = { id: "22222222-2222-4222-8222-222222222222", name: "Goa trip" };
const twin = { id: "33333333-3333-4333-8333-333333333333", name: "Goa" };

test("a token wakes the Dev it names, and an unknown id wakes nobody", () => {
	expect(
		resolveMentions(`<@dev:${goa.id}> and <@dev:${twin.id}>`, [goa]),
	).toEqual({ ids: [goa.id], ambiguous: [] });
});

test("a typed name wakes the one Dev that has it, the longest name first", () => {
	expect(resolveMentions("hey @goa trip, look", [goa, trip])).toEqual({
		ids: [trip.id],
		ambiguous: [],
	});
});

test("a name two Devs share wakes neither", () => {
	expect(resolveMentions("@Goa?", [goa, twin])).toEqual({
		ids: [],
		ambiguous: ["Goa"],
	});
});

test("an @ inside a word is not a mention", () => {
	expect(resolveMentions("mail me@goa.com", [goa]).ids).toEqual([]);
});

test("a Dev's @Name becomes a mention when one person or Dev here has that name", () => {
	const sam = { id: "44444444-4444-4444-8444-444444444444", name: "Sam Lee" };
	const chat = { people: [sam], devs: [goa, trip, twin] };
	expect(
		writeMentionTokens(
			`@sam lee and @Goa trip: mail sam@example.com, ask @Goa or <@dev:${goa.id}>`,
			chat,
		),
	).toBe(
		`<@user:${sam.id}> and <@dev:${trip.id}>: mail sam@example.com, ask @Goa or <@dev:${goa.id}>`,
	);
});
