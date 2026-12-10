# Mobile on main 78ec707a (with #10940, #10942, #10943, #10945), Dec 10 PM

EAS dev simulator, local dev stack, stub model. One take each. Times are seconds in the mp4.

## A - terminal session on an asleep cloud workspace: not filmed

Not filmable in the time. The rebooted machine needed about 12 minutes to get both tunnels past
Cloudflare 429 limits and a simulator past the EAS queue. Clip A needs a workspace whose stored
session is a terminal, which takes its own setup, so C was filmed first.

## clipB.mp4 - New session, chat option, in a workspace with sessions (9.2 s): driver miss

| Time (s) | On screen |
|---|---|
| 0.0-3.0 | "Say Hello" workspace on an empty chat: "No messages yet / Send a message to start this chat." (made during setup by New session > Claude). |
| 3.0-4.4 | Sessions menu open: "Say hello in one short sentence.", "claude" (checked), New session, Manage sessions, Copy session ID, Close session. |
| 4.5-9.2 | The driver's tap hit the "claude" row, not "New session". The menu closes and the same empty chat stays. |

The New session picker never opened in the take, so this clip does not test #10942. During the
setup step, outside the recording, New session > Claude went straight to the "No messages yet" chat.

## C - wake fails, then recovers: not filmed

The wake was blocked with a local fault flag on the dev API, but the EAS simulator session stopped
during the take (status STOPPED at 17:27 UTC). The recorder wrote no file.
