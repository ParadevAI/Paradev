export const formatTime = (at: Date) =>
	`${at.toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** What happened, as a title, then one `Field: value` line each, empty ones left out. */
export const turnHeader = (
	title: string,
	fields: [string, string | null | undefined][],
) =>
	[
		`## ${title}`,
		...fields.flatMap(([name, value]) => (value ? [`${name}: ${value}`] : [])),
	].join("\n");

/** The header field that names a message, by which the Dev can quote it and a session's log shows that it was read. */
export const messageIdField = (messageId: string): [string, string] => [
	"Message id",
	`#${messageId.slice(0, 8)}`,
];
