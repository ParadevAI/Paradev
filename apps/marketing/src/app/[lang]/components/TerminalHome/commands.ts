import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { TASK } from "./sessions";

export const INSTALL_BREW = "brew install paradevai/tap/paradev";
export const INSTALL_CURL = `curl -fsSL ${CANONICAL_URLS.MARKETING}/cli/install.sh | sh`;

export const RACE_LOOP = `task="${TASK}"
for agent in claude codex opencode; do
  paradev ws create --local \\
    --name "race-$agent" --tag race \\
    --branch "race/$agent" \\
    --agent "$agent" --prompt "$task"
done`;

export const START_HOST = "paradev start --daemon";

export const SERVER_SETUP: {
	id: string;
	label: MessageDescriptor;
	command: string;
}[] = [
	{ id: "brew", label: msg({ message: "Homebrew" }), command: INSTALL_BREW },
	{ id: "curl", label: msg({ message: "or curl" }), command: INSTALL_CURL },
	{
		id: "login",
		label: msg({ message: "sign in", context: "step of a server setup" }),
		command: "paradev auth login",
	},
	{
		id: "start",
		label: msg({ message: "start", context: "step of a server setup" }),
		command: START_HOST,
	},
	{
		id: "project",
		label: msg({
			message: "add a repository",
			context: "step of a server setup",
		}),
		command:
			"paradev projects create --local --name my-app --import ~/code/my-app",
	},
];

export const HOST_COMMANDS = {
	local: "paradev ws create --local --name fix-login --branch fix/login",
	remote:
		"paradev ws create --host $host --project $project --name fix-login --branch fix/login",
	cloud: "paradev ws create --host cloud --name fix-login",
	add: "paradev hosts add me@build-box",
} as const;

export interface UnixCommand {
	id: string;
	unix: string;
	command: string;
	description: MessageDescriptor;
}

export const UNIX_COMMANDS: UnixCommand[] = [
	{
		id: "worktree",
		unix: "git worktree add",
		command: "paradev ws create --local --name fix-login --branch fix/login",
		description: msg({ message: "Start a task in its own branch and folder." }),
	},
	{
		id: "pr",
		unix: "gh pr checkout",
		command: "paradev ws create --local --name review --pr 123",
		description: msg({ message: "Open a pull request in its own folder." }),
	},
	{
		id: "ps",
		unix: "ps",
		command: "paradev snapshot",
		description: msg({
			message: "List every agent on this machine, with its state.",
		}),
	},
	{
		id: "tail",
		unix: "tail",
		command:
			"paradev term read --local --workspace $ws --terminal $term --max-lines 50",
		description: msg({
			message: "Print the last 50 lines on an agent's screen.",
		}),
	},
	{
		id: "attach",
		unix: "tmux attach",
		command: "paradev term attach --local --workspace $ws --terminal $term",
		description: msg({
			message: "Open an agent here. Ctrl+] leaves it running.",
		}),
	},
	{
		id: "send",
		unix: "tmux send-keys",
		command:
			'paradev term send --local --workspace $ws --terminal $term --text "Add a test" --wait',
		description: msg({
			message: "Answer an agent and wait until it finishes or asks again.",
		}),
	},
	{
		id: "wait",
		unix: "wait",
		command:
			"paradev agents wait --local --workspace $ws --terminal $term --until settled",
		description: msg({ message: "Block until it finishes or needs you." }),
	},
	{
		id: "expect",
		unix: "expect",
		command:
			'paradev term wait --local --workspace $ws --terminal $term --match "listening on"',
		description: msg({ message: "Block until its screen matches a pattern." }),
	},
	{
		id: "handoff",
		unix: "a | b",
		command:
			"paradev agents create --local --workspace $ws --agent codex --from-terminal $term",
		description: msg({
			message: "Hand one agent's recent context to another.",
		}),
	},
	{
		id: "cron",
		unix: "crontab",
		command:
			'paradev auto create --local --workspace $ws --name nightly --prompt-file nightly.md --rrule "FREQ=DAILY;BYHOUR=3;BYMINUTE=0"',
		description: msg({
			message:
				"Run an agent every night, or on a GitHub, Slack or Linear event. Needs a paid plan.",
		}),
	},
	{
		id: "ssh",
		unix: "ssh",
		command: HOST_COMMANDS.add,
		description: msg({
			message: "Set up your own server. Needs a paid plan.",
		}),
	},
	{
		id: "xargs",
		unix: "xargs",
		command:
			"paradev ws list --local --tag race --quiet | xargs paradev ws archive --local",
		description: msg({ message: "Archive every workspace tagged race." }),
	},
	{
		id: "man",
		unix: "man",
		command: "paradev schema",
		description: msg({
			message: "Print the whole CLI as JSON for an agent to read.",
		}),
	},
];
