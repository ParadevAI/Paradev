# Mobile on main f4f2b62a (with #10940, #10942, #10943, #10945, #10955), Dec 10 PM

EAS dev simulator, local dev stack, stub model. One take each. Times are seconds in the mp4; the
tap on the workspace row (or the Sessions button) is at about 2.0-3.0 s.

Retry round (17:38-18:00 UTC): clipA.mp4, clipB-retry.mp4, clipC.mp4, clipC-screens.png.
The first round's clipB.mp4 (driver miss, picker never opened) is kept for reference.

## clipA.mp4 - terminal session on an asleep cloud workspace (13.6 s)

Setup: box with one chat, then New session > Shell, so the saved session is a terminal. Box put to
sleep, app cold-started.

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-4.0 | "Hello Greeting" opens on a centered spinner. |
| 4.5-9.4 | Terminal view: key bar (esc, return, tab, arrows, ^C), empty terminal, banner "This cloud workspace is waking up, which can take up to 30 seconds after it has been idle." |
| 9.5-9.9 | Banner changes to "Connecting...". |
| 10.0-10.4 | Screen switches to the chat session: "Loading chat". |
| 10.5-13.6 | Chat history ("Say hello in one short sentence." / "Hello there! Nice to meet you."). |

Verdict: **pass** for #10940: spinner first, and "Starting workspace" never shows (checked in
every state of the take). **Defect**: the terminal never comes back. After the wake the shell session is
gone (box sleep ends terminal sessions) and the screen falls over to the chat at 10.0 s, with no
message that the terminal ended.

## clipB-retry.mp4 - New session > Claude in a workspace with sessions (13.6 s)

"New session" and "Claude" tapped by label.

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Existing chat with history. |
| 3.0-3.9 | Sessions menu: Terminal, claude, New session, Manage sessions, Copy session ID. |
| 4.0-6.0 | New session sheet: Claude, Amp, Codex, Gemini, OpenCode, Oh My Pi. |
| 6.0-6.4 | Claude tapped, sheet slides down. |
| 6.5-6.8 | Old chat history still on screen. |
| 6.9-7.3 | Blank: header and composer, empty transcript (about 0.5 s). |
| 7.4-13.6 | Blank chat view: "No messages yet / Send a message to start this chat." |
| 8.0-9.5 | Blue "Refreshing..." bar at the top: the dev client's banner, not the app. |

Verdict: **defect**: about 0.5 s of blank transcript (6.9-7.3) between the old chat and the blank
chat view. The blank chat view does not show at once.

## clipC.mp4 + clipC-screens.png - blocked wake, then recovery (115 s)

The wake was blocked with a local fault flag on the dev API (cloudWorkspace.access throws), on a box
that is asleep with one chat. The flag was removed 3 s after "Reconnecting..." showed, then Retry tapped.

The screen recording dropped the pill frames: the mp4 shows the history the whole time. The take's
own screenshots (clipC-screens.png, top to bottom) show the screen at each state change:

| Time after tap (s) | On screen (from the take's screenshots and accessibility log) |
|---|---|
| 0.9-8.5 | History with pill "Waking up workspace ~29s" counting to "~23s", with Retry. |
| 9.9 | Pill becomes "Reconnecting..." with Retry. No "Still waking up". |
| 14.4 | Block removed. |
| 15.4 | Retry tapped. |
| 19.3-118 | Pill gone, Sessions button back in the header, history shown. Recovered. |

Verdict: **pass** for #10943/#10945: "Reconnecting..." with Retry after the retries (about 10 s),
and recovery on Retry. Not tested: terminals coming back, because this box had only a chat.
Recording defect: the mp4 does not show the pill; rely on clipC-screens.png.

## clipA-fix.mp4 - clip A again with the fix (branch fix/mobile-terminal-after-wake) (23.3 s)

Same setup: saved session is a Shell terminal, box asleep, app cold-started.

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Home list. |
| 3.0-3.9 | "Say Hello" opens on a centered spinner. |
| 4.0-9.4 | Terminal view with key bar and the banner "This cloud workspace is waking up, which can take up to 30 seconds after it has been idle." |
| 9.5-23.3 | Banner gone. Terminal shows "Session Contents Restored" and the shell prompt. It stays on the terminal; no switch to the chat. |

clipA-fix-terminal.png: the terminal area at 6 s, 9.6 s and 20 s.

## clipB-main.mp4 - clip B again on main 7e78d31f (with #10957) (13.0 s)

Workspace with one chat. "New session" and "Claude" tapped by label. Own dev stack, test account.

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | Existing chat with history. |
| 3.0-3.5 | Sessions menu: the chat, New session, Manage sessions, Copy session ID, Close session. |
| 4.0-5.9 | New session sheet: Claude, Amp, Codex, Gemini, OpenCode, Oh My Pi. |
| 5.9-6.5 | Claude tapped; the sheet slides down over the existing chat. |
| 6.53 | "No messages yet / Send a message to start this chat." while the sheet is still sliding out. |
| 6.5-13.0 | Blank chat view stays. |

Verdict: **pass**. Checked at 30 fps from 5.9 to 6.7 s: no blank transcript frame. The view goes
from the existing chat straight to "No messages yet".
