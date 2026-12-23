export type Panel =
	| { kind: "info" }
	| { kind: "task"; id: string }
	| { kind: "message"; id: string }
	| { kind: "workspace"; id: string }
	| { kind: "page"; slug: string };
