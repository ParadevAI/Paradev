# Full interaction over raw CDP

Keep the socket open through verification. It keeps the page awake and
emulates focus without switching workspaces.

```bash
paradev browser cdp --workspace <id> --pane <paneId> --json
```

The printed `url` speaks CDP directly (`Page`, `Runtime`, `DOM`, `Input`,
`Network`, …). It embeds an auth token, so treat it as a secret and keep it out
of shared logs. Use the URL as `cdpUrl` in Node 22+ or Bun.

```js
const ws = new WebSocket(cdpUrl);
let id = 0;
const send = (method, params) =>
  new Promise((resolve) => {
    const myId = ++id;
    const h = (e) => {
      const m = JSON.parse(e.data);
      if (m.id !== myId) return;
      ws.removeEventListener("message", h);
      resolve(m.result);
    };
    ws.addEventListener("message", h);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });

await new Promise((r) => ws.addEventListener("open", r, { once: true }));
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
};

try {
  const field = 'document.querySelector("#email")';
  const { x, y, width, height } = await evaluate(`${field}.getBoundingClientRect().toJSON()`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", {
      type, x: x + width / 2, y: y + height / 2, button: "left", clickCount: 1,
    });
  }
  if (!await evaluate(`document.activeElement === ${field}`)) throw new Error("Field not focused");
  await send("Input.insertText", { text: "ada@example.com" });
  if (!await evaluate(`${field}.value === "ada@example.com"`)) throw new Error("Input did not match");
} finally {
  ws.close();
}
```

Gotchas that keep CDP flows reliable:

- One CDP session per pane. A second concurrent attach is rejected with close
  code 1013 until the first disconnects; close the socket when done, then retry.
- After a click that should focus a field, verify `document.activeElement`
  before `Input.insertText`, and poll a selector or state check after each
  action rather than sleeping a fixed time; the guest repaints slowly when the
  window is backgrounded.
- To submit with Enter, the `keyDown` must carry the character:
  `{type: "keyDown", key: "Enter", code: "Enter", text: "\r", unmodifiedText: "\r", windowsVirtualKeyCode: 13}`
  then the matching `keyUp`. Without `text: "\r"` no char is generated and
  forms silently don't submit.
- `Page.navigate` obeys the same scheme allowlist as the CLI.
