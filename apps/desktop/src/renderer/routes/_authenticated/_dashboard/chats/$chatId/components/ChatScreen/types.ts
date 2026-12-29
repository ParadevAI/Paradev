/** What a tab beside the conversation shows. A page's and a workspace's title is known once it loads. */
export type SidePaneData =
	| { kind: "new-tab" }
	| { kind: "tasks" }
	| { kind: "triggers" }
	| { kind: "plugins" }
	| { kind: "memory" }
	| { kind: "people" }
	| { kind: "task"; taskId: string }
	| { kind: "trigger"; triggerId: string }
	| { kind: "message"; messageId: string }
	| { kind: "workspace"; workspaceId: string; title?: string }
	| { kind: "page"; slug: string; title?: string };
