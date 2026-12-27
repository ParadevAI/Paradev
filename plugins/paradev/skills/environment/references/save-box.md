# Save this box

`paradev environments replace` copies this box into the environment you were given and keeps its ID, name and variables. Do not use `paradev environments save`: it makes a new environment, and the one you were given stays without a snapshot. If the environment's `sourceKind` is already `fork`, it has a snapshot: ask the user before you replace it.

The save keeps the checkout, the home directory and system packages. It drops `/workspace/.env`, `~/.gitconfig`, agent sign-ins, Claude chat history and shell history. Other files in home are kept, such as tool logins you made with your own commands: remove those first. Put system packages (`apt`) in `[install]` too: the next build starts from a bare box.

The save stops this box for about a minute, then starts it again. Everything running in it stops, your turn too. So:

1. Finish all other work. Write down the environment's `sourceRef` from `paradev environments list --json`: the save changes it.
2. Start the save in the background with a delay. It checks the `sourceRef` again just before it saves, and stops if the snapshot changed since you looked:

   ```bash
   mkdir -p ~/.cache && E=<environment-id> R=<sourceRef you wrote down> setsid nohup sh -c 'sleep 60; now=$(paradev environments list --json | jq -r --arg e "$E" ".[] | select(.id == \$e) | .sourceRef"); [ "$now" = "$R" ] || { echo "Not saved: the snapshot changed from $R to $now. Ask the user before you replace it."; exit 1; }; paradev environments replace "$E" --workspace "$PARADEV_SANDBOX_WORKSPACE_ID" --yes' >~/.cache/paradev-environment-save.log 2>&1 </dev/null &
   ```

3. Send the final message at once. Keep it short, tell the user to wait for the restart before they reply, and to reply anyway if this workspace has not restarted after 3 minutes. Run no more commands.

When the user comes back, check that the save worked: in `paradev environments list --json` the environment's `sourceRef` differs from the one you wrote down, and its `sourceKind` is `fork`. The server can still be saving for up to 5 minutes after the box restarts, so if the `sourceRef` did not change, check again every 30 seconds for 5 minutes. Only then is the save failed: read `~/.cache/paradev-environment-save.log`. It is empty after a save that worked, and after one that failed on the server once it stopped the box. Save again, and tell the user if it fails again. Then delete the log.

If the box never restarted, the save can still have worked: the server saves even when it cannot start the box again. Do the same check.
