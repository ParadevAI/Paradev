import { expect, it } from "bun:test";
import { addAccountCommand } from "./addAccountCommand";

it("signs Claude into the Console and marks the dir only after success", () => {
	expect(addAccountCommand("api")).toBe(
		'mkdir -p "$HOME/.claude-api" && CLAUDE_CONFIG_DIR="$HOME/.claude-api" claude auth login --console && printf claude > "$HOME/.claude-api"/.superset-api-billing',
	);
});
