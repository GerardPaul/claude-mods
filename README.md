# claude-mods

Mods for Claude Code. Each mod lives in its own folder under `mods/` and installs on its own.

| Mod | What it does |
| --- | --- |
| [usage](mods/usage) | Band above the prompt with 5-hour and weekly plan usage, bars and reset countdowns. Hide or show it with its button or `/usage-toggle`. |
| [activity](mods/activity) | Fantasy quest board pane: plan usage gauges, the quest (your prompt) with its steps, then a pixel-art character card for Claude and each subagent, with a speech bubble saying what it does now, a fold-out action log, a past quests list, and a status line naming what runs. Reopen it with `/activity`. |

## Install

Add the marketplace once, at the prompt of a terminal session:

```
/plugin marketplace add GerardPaul/claude-mods
```

Install one mod:

```
/plugin install usage@claude-mods
```

Install all mods: run `/plugin install <mod>@claude-mods` for each mod in the table, or open `/plugin`, pick the `claude-mods` marketplace and select every mod.

From a shell:

```
claude plugin marketplace add GerardPaul/claude-mods
claude plugin install usage@claude-mods
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `GerardPaul/claude-mods`, then Add plugin.

## Add a mod

1. Create `mods/<name>/` with `.claude-plugin/plugin.json`, `hooks/hooks.json` and `hooks/register.tsx`.
2. Add an entry to `.claude-plugin/marketplace.json`:
   ```json
   { "name": "<name>", "source": "./mods/<name>", "description": "<one line>" }
   ```
3. Add a row to the table above.
4. Check it:
   ```
   claude plugin validate mods/<name>
   claude plugin test mods/<name>
   ```

## Usage mod notes

Limits show after the first reply in a session, and only on a Claude subscription plan. Bars turn yellow at 70% and red at 90%.
