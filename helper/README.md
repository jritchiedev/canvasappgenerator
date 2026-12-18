# Process server

The **Process** button on the review screen of the web converter sends the converted app to your process server. The server finishes it with Codex and the [PowerLibs](https://www.powerlibs.com/mcp) MCP server: it checks the YAML against the Power Apps rules, fixes errors and wires up the logic the design implies (submit, cancel, validation, empty states, the items in the data checklist), without moving anything. The finished files come back to the page, so you download the app or copy the screens as usual.

Codex signs in with a ChatGPT account, so runs use that ChatGPT plan, not an API key. The page never names Codex or ChatGPT; it only talks about "your process server".

The server can run on any machine, such as a headless box in the office, and you can use it from any computer.

## Set up the server once

1. Install [Node](https://nodejs.org) 18 or later.
2. Install Codex and sign in with ChatGPT. On a machine with no browser, use the device code sign-in: it prints a link and a code to open on any other device.
   ```
   npm install -g @openai/codex
   codex login --device-auth
   ```
   (You may need to turn on device code sign-in in your ChatGPT security settings first. If it is not available, sign in on another computer with `codex login` and copy `~/.codex/auth.json` to the same place on the server.)
3. Add PowerLibs to Codex. With a PowerLibs API key (from powerlibs.com/mcp/api-key), add this to `~/.codex/config.toml` on the server and set `POWERLIBS_API_KEY` in the server's environment:
   ```toml
   [mcp_servers.powerlibs]
   url = "https://www.powerlibs.com/api/mcp"
   bearer_token_env_var = "POWERLIBS_API_KEY"
   ```
   If `POWERLIBS_API_KEY` is set and Codex has no `powerlibs` server, the process server adds it for each run anyway. (`codex mcp add powerlibs --url https://www.powerlibs.com/api/mcp` and `codex mcp login powerlibs` also work, but the sign-in needs a browser.)
4. Copy `process-server.mjs` to the server and check everything is ready:
   ```
   node process-server.mjs check
   ```
5. Start it: `node process-server.mjs`. It prints its address and an **access key**. The key is kept in `~/.figma2pa-process.json` (or set `PROCESS_KEY` yourself). `node process-server.mjs new-key` makes a new one.

## Reach it from other computers

The converter site is served over HTTPS, so browsers only let it talk to a server on another machine over **HTTPS**. Pick one:

- **Tailscale (recommended for your own devices).** Install Tailscale on the server and on the computers you use, then on the server run `tailscale serve --bg 47615`. Use the `https://<server>.<tailnet>.ts.net` address it prints. Only devices on your tailnet can reach it. Use `tailscale funnel` instead if you want it reachable from anywhere.
- **Cloudflare Tunnel.** On the server, `cloudflared tunnel --url http://localhost:47615` gives you a `https://….trycloudflare.com` address straight away (it changes each time). For a fixed address, set up a named tunnel on your own domain.
- **Your own certificate.** `node process-server.mjs --remote --tls-cert cert.pem --tls-key key.pem` serves HTTPS on every network address. The certificate must be one your browsers trust.

With Tailscale or Cloudflare, keep the server on its default `127.0.0.1` address: the tunnel connects to it locally. `--remote` (all addresses, plain HTTP) only works from `http://localhost` pages and other local tools.

Every request needs the access key, and the server only answers the converter site (jritchiedev.github.io) and `localhost` pages. Add your own site with `--allow-origin https://your.site`.

## Keep it running

- **Windows:** Task Scheduler > Create Task > Triggers: At startup > Actions: Start a program `node` with arguments `C:\path\to\process-server.mjs`, and tick "Run whether user is logged on or not". Run it as the user who signed in to Codex.
- **Linux:** a systemd unit, run as the user who signed in to Codex:
  ```ini
  [Unit]
  Description=Figma to Power Apps process server
  After=network-online.target

  [Service]
  User=youruser
  Environment=POWERLIBS_API_KEY=pl_your_key
  ExecStart=/usr/bin/node /opt/figma2pa/process-server.mjs
  Restart=on-failure

  [Install]
  WantedBy=multi-user.target
  ```

## Use it

1. In the converter, convert, then click **Process** on the review screen.
2. The first time, open **Server** and paste the address and access key, then **Save and connect**. The browser remembers them (Help > Forget removes them).
3. Add anything else it should do, such as which list a form saves to, and click **Process**. A run usually takes a few minutes. **Stop** ends it and leaves the files as they were. If you close the tab, the run finishes on the server anyway.

## How it works

- For a whole app, the page sends the `.msapp`. The server unpacks it into a new temporary folder, Codex edits the source YAML in `Src/`, and the server packs the app again with every other file unchanged. For screens or containers to paste, it sends the `.pa.yaml` files and `App.Formulas.txt` instead.
- A run is a job: the page starts it, then checks on it every couple of seconds, so it holds up through tunnels and long runs. Finished runs are kept for an hour.
- Codex runs as `codex exec --sandbox workspace-write` in that folder, so it can only write there. The prompt tells it to keep every position, size and colour, not to invent connection details, and not to name itself.
- Codex sends the app's YAML to OpenAI to work on it, the same as any Codex run.
- One run at a time. Runs stop after 20 minutes (`--timeout` in minutes). The temporary folder is deleted afterwards (`--keep` keeps it).
- After processing, **Download solution** is hidden because the solution was built from the app before processing. Convert again to get one.

Options: `--port`, `--host`, `--remote`, `--tls-cert`, `--tls-key`, `--codex <path to codex>`, `--model <name>`, `--timeout <minutes>`, `--allow-origin <url>`, `--keep`.
