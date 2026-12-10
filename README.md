# Mobile on main 1d08b0fb (after #10913 and #10918)

EAS dev simulator, local dev stack, stub model, signed in as the local test admin. One take each.
The recorder writes a frame only when the screen changes, so each clip ends at its last change.
Times are seconds in the mp4. The tap on the workspace row is at about 2.9-3.0 s in every clip.

## clip1.mp4 - open a cloud workspace that is asleep and has one chat (14.0 s)

| Time (s) | On screen |
|---|---|
| 0.0-2.9 | Home list: Hello-World, "Say Hello" and "Hello greeting". |
| 2.9-9.0 | "Say Hello" chat. Top pill "Waking up workspace ~30s" counting to "~25s", with Retry. "Loading chat" spinner in the middle. Empty composer. |
| 9.0-9.9 | Pill and loader go away. Transcript is blank. At about 9.3 s the history shows for about 75 ms, then blank again. |
| 9.9-12.4 | "Loading chat" comes back, with no pill. |
| 12.5-12.6 | Blank again for about 0.1 s. |
| 12.7-14.0 | History: "Say hello in one short sentence." and "Hello there! Nice to meet you." It stays. |

Answers:
- "No sessions yet" flash: **no**. "No sessions yet" and "No messages yet" are in no frame (checked by script on every frame).
- Blank frame before the chat: **yes**. About 0.9 s of blank transcript in total: about 0.8 s at 9.0-9.9 (broken by a 75 ms history flash) and about 0.1 s at 12.5-12.6.
- Loader on screen: about **8.5 s** in total, in two parts: 6.1 s with the wake pill (2.9-9.0), then 2.5 s without it (9.9-12.4).

Defect (follow-up): after the wake, the screen goes loader, blank, history flash, loader again, history. The loader does not stay until the chat is drawn on this path.

## clip2.mp4 - open a workspace with zero sessions, type, send (17.1 s)

The only session was closed first (Sessions > Close session).

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-3.5 | Push into "Say Hello". |
| 3.5-7.0 | Blank chat: header, empty transcript, "Type a message...". No loader, no empty-state text. |
| 7.0-9.3 | Keyboard opens, "Say hello in one short sentence." is typed. |
| 9.5 | Message bubble and "Working..." show. Keyboard closes. |
| 10.0 | Stop button in the composer. |
| 11.0 | Reply streams in: "Hello there! Nice". |
| 11.5-17.1 | Full reply with copy and fork icons. Session started. |

No defect seen.

## clip3.mp4 - same as clip 2, fast second send attempted (17.4 s)

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-7.5 | Push, then blank chat as in clip 2. |
| 7.5-11.0 | Keyboard opens, first message typed. |
| 11.5 | Bubble and "Working...". Send closes the keyboard. |
| 12.0-17.4 | Reply. Nothing more. |

The second message was never sent: the driver typed it without a tap on the composer, and the keyboard was closed. A fault of the take, not of the app. See clip3b.

## clip3b.mp4 - re-take with a tap on the composer before the second message (18.4 s)

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-7.5 | Push, then blank chat as in clip 2. |
| 7.5-9.3 | Keyboard opens, first message typed. |
| 9.5 | First bubble and "Working...". Keyboard closes. |
| 10.0 | "Working..." under the first bubble. |
| 10.5-11.0 | Composer tapped again: keyboard opens, stop button shows (turn still running). |
| 11.0 | First reply streams in ("Hello"). |
| 11.5 | "A" in the composer (iOS AutoFill bar shows). First reply complete at 12.0. |
| 12.0-13.0 | "Again." in the composer, Send button enabled. |
| 13.5 | Second bubble "Again." and "Working...". Keyboard closes. |
| 14.0 | Second reply streams in. |
| 14.5-18.4 | Both turns in order: two user bubbles, two replies, each with copy and fork icons. |

The second bubble came 4.0 s after the first (9.5 s to 13.5 s), not within 2 s: the simulator driver took 1.0 s to reopen the keyboard and 2.5 s to fill and send. The first reply was already complete (12.0 s) when the second message went, so this take does not test a send during a running turn. Both turns are in order with no loss or duplicate. Open: a second send while the first turn is still running.

## clip1b.mp4 - clip 1 again on main 9df59398 (with #10930) (24.5 s)

Same setup: cloud workspace asleep with one chat ("Hello greeting"), app cold-started, row tapped.

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-3.4 | Push into "Hello greeting". |
| 3.4-3.9 | "Waking up workspace ~30s" pill with Retry, "Loading chat" in the middle. |
| 4.0-6.4 | History drawn ("Say hello in one short sentence." / "Hello there! Nice to meet you.") with the wake pill still on top, counting ~27s to ~25s. |
| 6.5-11.5 | Pill gone. History stays. |
| 12.0-13.5 | Sessions menu opened by the driver (claude, New session, Manage sessions, Copy session ID, Close session). |
| 13.5-24.5 | The driver's next tap opened a terminal input, not a new chat. The new-chat send was not done. |

Answers:
- Blank frames before the chat: **none** (0 ms; script checked every frame).
- Does the loader leave and come back: **no**. "Loading chat" shows once and gives way directly to the history.
- Total loader time: about **0.5 s** (3.4-3.9). The wake pill stays on top of the drawn history until 6.4 s.
- "No sessions yet" or "No messages yet": none.
- First message in an empty new chat: **not filmed**. The driver tapped a wrong menu row.
