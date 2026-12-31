---
name: page
description: Draft or publish a Paradev Page for a progress report, task list or handoff. Use when the user asks for a Paradev Page or an update to an existing one.
---

# Publish a Paradev Page

Use only the connected Paradev MCP tools. If the user wants a draft, show it in the conversation and stop.

1. Confirm the requested content and audience. Omit private notes and unrelated workspace details. Summarize findings and include only links intended for the audience.
2. For an update, find the exact page with `pages_list` using `search` and verify the title, current version and visibility with `pages_get` using its `id`. Check `canEdit`. When the served and latest versions differ, confirm which version the user wants to update. If you lack the complete source or replacement, ask for it before updating.
3. Prepare one self-contained HTML document with a title, readable headings and inline CSS. Escape user text as HTML. Keep all data in the document. Use static content that fits narrow screens.

Publish only on request. Pass the full document as `html` to `pages_publish`, with a `title` and a short version `label`.

- For a new page, explicitly set `visibility` to `just_me` unless the user chose a broader audience. Use `org` for the organization or `everyone` for anyone with the link.
- For an update, pass the existing `pageId` and omit `visibility` unless the user requested a change. Individual and team shares can still apply to a page with `just_me` visibility. Check the audience before updating. When only the owner should have access and you cannot verify existing shares, offer to create a new private page.

Use `pages_get` to verify the page ID and visibility. Check whether `servedVersion` matches the new version. If an older version is pinned, say so and leave the pin intact. Share the page’s `url` and report its visibility setting. Keep the ID for the next revision.
