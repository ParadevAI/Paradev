# Full interaction over raw CDP

Get the pane's CDP WebSocket endpoint with the CLI.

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
await send("Page.enable");
await send("Runtime.enable");
await send("DOM.enable");

// Focus a text field by resolving its center, then dispatching a real click.
const sel = "#email";
const { result } = await send("Runtime.evaluate", {
  expression: `(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;const b=el.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2};})()`,
  returnByValue: true,
});
if (!result.value) throw new Error(`not found: ${sel}`);
const { x, y } = result.value;
await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });

// Confirm the field is focused before typing, then type into it.
const focused = await send("Runtime.evaluate", {
  expression: `document.activeElement === document.querySelector(${JSON.stringify(sel)})`,
  returnByValue: true,
});
if (focused.result.value) await send("Input.insertText", { text: "ada@example.com" });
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
