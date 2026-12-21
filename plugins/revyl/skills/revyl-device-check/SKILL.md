---
name: revyl-device-check
description: Check an app change on a real Revyl cloud device (iPhone, Android phone, or browser) and show it live in a Paradev browser pane. Use when the user asks to run, preview, test, or verify the app on a phone, simulator, emulator, or device, or to check a branch or pull request on iOS or Android.
argument-hint: the app, platform, and branch or build to check
allowed-tools: mcp__revyl__*
---

# Check the change on a Revyl device

A device session uses the organization's device time until it stops, so start
one only for a check the user asked for, and always stop it.

## 1. Find the app and the build

Read app IDs from the nearest `.revyl/config.yaml` when there is one;
otherwise call `list_apps` with `platform` or `search`. Never guess an ID.
For a branch or pull request, call `list_builds` with `app_id` and `branch`
and use a build that is ready for a device session. Without a branch, the
session installs the app's default build.

## 2. Confirm once

Ask one question naming the app, platform, and build, and say the session uses
device time. Start nothing without a yes, unless the request already named all
of them.

## 3. Start the device and show it

Call `start_device_session` with `platform` and `build_id` (or `app_id`
alone for the default build; web always needs `app_id`). Record the
`session_id`. Open the live device next to this terminal:

```bash
paradev browser open --workspace "$SUPERSET_WORKSPACE_ID" --url "<viewer_url>" --target new-tab
```

Also give the user `viewer_url` as a link. A pane an agent opens has none of
the user's logins, so the first time the user signs in to Revyl in that pane.

## 4. Act and check

Pass the recorded `session_id` to every call from here on, including
`stop_device_session` and `get_session_recording`. Drive only the changed
behavior with `device_instruction`, one plain-language step at a time, and
check outcomes with `device_validation`. Take a `screenshot` and look at it
before you describe the screen. A failed step is
a finding to report, not a reason to start another device.

## 5. Stop, then report

Call `stop_device_session` as soon as you have a verdict, when a step fails,
and before you finish for any other reason, and confirm it stopped. Then
report pass or fail, what you checked, the screenshot, and the recording link
from `get_session_recording`.
