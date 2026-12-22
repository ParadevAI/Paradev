/** How the turns that reply in the chat open (see the server's turn prompts); a task's, an ask's or events' don't. */
export const CHAT_TURN =
	/^## (?:New message|Answer to your question|New Dev|New group|Added to the group|Trigger event|Automation)\b/;
