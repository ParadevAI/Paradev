import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";

export function toolLabel(name: string, subject: string | null): string {
	const what = subject ?? "";
	switch (name) {
		case "list_workspaces":
			return i18n._(msg({ message: "Checking workspaces" }));
		case "get_workspace":
			return subject
				? i18n._(msg({ message: `Looking at ${what}` }))
				: i18n._(msg({ message: "Looking up a workspace" }));
		case "list_sessions":
			return subject
				? i18n._(msg({ message: `Listing sessions in ${what}` }))
				: i18n._(msg({ message: "Listing sessions" }));
		case "read_session":
			return subject
				? i18n._(msg({ message: `Reading ${what}` }))
				: i18n._(msg({ message: "Reading a session" }));
		case "list_pull_requests":
			return subject
				? i18n._(msg({ message: `Checking pull requests in ${what}` }))
				: i18n._(msg({ message: "Checking pull requests" }));
		case "list_pages":
			return i18n._(msg({ message: "Looking for pages" }));
		case "open_page":
			return subject
				? i18n._(msg({ message: `Opening ${what}` }))
				: i18n._(msg({ message: "Opening a page" }));
		case "show":
			return subject
				? i18n._(msg({ message: `Opening ${what}` }))
				: i18n._(msg({ message: "Opening a screen" }));
		case "send_message":
			return subject
				? i18n._(msg({ message: `Sending a message to ${what}` }))
				: i18n._(msg({ message: "Sending a message" }));
		case "restart_workspace":
			return subject
				? i18n._(msg({ message: `Restarting ${what}` }))
				: i18n._(msg({ message: "Restarting a workspace" }));
		case "read_page":
			return i18n._(msg({ message: "Reading the page" }));
		case "create_workspace":
			return i18n._(msg({ message: "Creating a workspace" }));
		case "start_agent":
			return subject
				? i18n._(msg({ message: `Starting an agent in ${what}` }))
				: i18n._(msg({ message: "Starting an agent" }));
		case "stop_agent":
			return subject
				? i18n._(msg({ message: `Stopping the agent in ${what}` }))
				: i18n._(msg({ message: "Stopping an agent" }));
		case "create_task":
			return i18n._(msg({ message: "Creating a task" }));
		case "list_tasks":
			return i18n._(msg({ message: "Looking at tasks" }));
		case "end_session":
			return i18n._(msg({ message: "Ending the call" }));
		default:
			return name;
	}
}
