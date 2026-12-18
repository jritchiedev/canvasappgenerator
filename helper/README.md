# Process with Codex

The **Process** button on the review screen of the web converter hands the converted app to Codex on your own computer. Codex finishes it with the [PowerLibs](https://www.powerlibs.com/mcp) MCP server: it checks the YAML against the Power Apps rules, fixes errors, and wires up the logic the design implies (submit, cancel, validation, empty states, the items in the data checklist), without moving anything. The finished files come back to the page, so you download the app or copy the screens as usual.

Codex signs in with your ChatGPT account, so a run uses your ChatGPT plan, not an API key.

## Set up once

1. Install [Node](https://nodejs.org) 18 or later.
2. Install Codex and sign in with ChatGPT:
   ```
   npm install -g @openai/codex
   codex login
   ```
3. Add PowerLibs to Codex and sign in to it:
   ```
   codex mcp add powerlibs --url https://www.powerlibs.com/api/mcp
   codex mcp login powerlibs
   ```
   Or, with a PowerLibs API key (from powerlibs.com/mcp/api-key), add this to `~/.codex/config.toml` and set `POWERLIBS_API_KEY` in your environment:
   ```toml
   [mcp_servers.powerlibs]
   url = "https://www.powerlibs.com/api/mcp"
   bearer_token_env_var = "POWERLIBS_API_KEY"
   ```
   If `POWERLIBS_API_KEY` is set and Codex has no `powerlibs` server, the helper adds it for each run.
4. Download `codex-helper.mjs` (the link in the Process dialog, or `helper/` in this repo) and check everything is ready:
   ```
   node codex-helper.mjs check
   ```

## Use it

1. Run `node codex-helper.mjs` and leave the window open.
2. Convert in the web converter, then click **Process** on the review screen. Add anything else it should do, such as which list a form saves to, and click **Process**.
3. Watch Codex work in the dialog. When it is done, the review screen shows the finished files. Download the app or copy the screens.

A run usually takes a few minutes. **Stop** ends it and leaves the files as they were.

## How it works

- The helper listens on `http://127.0.0.1:47615` only. It answers the converter page (jritchiedev.github.io) and pages on `localhost`; any other site gets a 403. Add your own address with `--allow-origin https://your.site`.
- For a whole app, the page sends the `.msapp`. The helper unpacks it into a new temporary folder, Codex edits the source YAML in `Src/`, and the helper packs the app again with every other file unchanged. For screens or containers to paste, it sends the `.pa.yaml` files and `App.Formulas.txt` instead.
- Codex runs as `codex exec --sandbox workspace-write` in that folder, so it can only write there. The prompt tells it to keep every position, size and colour, and not to invent connection details.
- Codex sends the app's YAML to OpenAI to work on it, the same as any Codex run. Nothing else leaves your computer.
- The temporary folder is deleted after the run (`--keep` keeps it, for checking what Codex did).
- One run at a time. Runs stop after 20 minutes (`--timeout` in minutes).
- After processing, **Download solution** is hidden because the solution was built from the app before processing. Convert again to get one.

Options: `--port`, `--codex <path to codex>`, `--model <name>`, `--timeout <minutes>`, `--allow-origin <url>`, `--keep`.

Chrome and Edge may ask to let the site use devices on your local network the first time: allow it. Safari can't reach a helper on your computer from a website.
