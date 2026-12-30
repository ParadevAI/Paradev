/** The words Claude Code reads as "clear" after /goal. */
const CLEAR_WORDS = new Set([
	"clear",
	"stop",
	"off",
	"reset",
	"none",
	"cancel",
]);

export function clearsGoal(goalText: string): boolean {
	return CLEAR_WORDS.has(goalText.trim().toLowerCase());
}
