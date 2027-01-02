/** Who can sign a cloud workspace's agent in: it runs on its creator's accounts. */
export type CloudSignIn =
	| { by: "unknown" }
	| { by: "viewer"; state: "needed" | "renewed" | "manual" | "unchecked" }
	| { by: "creator"; name: string | null; inTerminal?: boolean };
