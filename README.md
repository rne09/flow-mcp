# flow-mcp

An **MCP server that drives [Google Flow](https://flow.google.com)** (Veo / Nano Banana) in a real Chrome window, so an AI agent (Claude, Codex, Cursor…) can:

- create **reusable characters** from reference sheets,
- **queue generations** (one or many) with characters attached as ingredients,
- **wait** for them to finish and report errors,
- **download** the results straight to a folder, including **1080p upscales**, without “Save as” dialogs.

Built for producing short animated series (e.g. a vertical stop-motion clay series) where you generate many 8-second clips and need them on disk fast.

> ⚠️ **Unofficial.** This tool automates Flow's web interface with your own account. It is not affiliated with Google. Flow's UI can change and break the selectors, and automating a consumer web app may conflict with Google's Terms of Service: use it at your own risk, on your own account, at a human pace. For a supported API, see Google's [Vertex AI Creative Studio MCP servers](https://googlecloudplatform.github.io/vertex-ai-creative-studio/experiments/mcp-genmedia/).

---

## How it works

- Launches **Chrome** (or Edge) through Playwright with a **persistent profile** in `~/.flow-mcp/profile`. The first time, a window opens: **sign in to Google there once**; later sessions reuse that login.
- Finds Flow's controls by their accessible labels, in **Spanish and English**.
- Downloads are captured by the browser automation and saved with `saveAs`, so they land exactly in the folder you choose.

## Install

Requirements: Node.js 18+ and Google Chrome.

```bash
git clone https://github.com/rne09/flow-mcp.git
cd flow-mcp
npm install
```

### Add it to Claude Code

```bash
claude mcp add flow -- node /absolute/path/to/flow-mcp/src/index.js
```

Or in any MCP client config:

```json
{
  "mcpServers": {
    "flow": {
      "command": "node",
      "args": ["/absolute/path/to/flow-mcp/src/index.js"],
      "env": {
        "FLOW_DOWNLOAD_DIR": "/Users/me/Videos/flow",
        "FLOW_BROWSER_CHANNEL": "chrome"
      }
    }
  }
}
```

| Variable | Default | Purpose |
|---|---|---|
| `FLOW_PROFILE_DIR` | `~/.flow-mcp/profile` | Browser profile that keeps your Google login |
| `FLOW_DOWNLOAD_DIR` | `~/Downloads/flow-mcp` | Default folder for downloads |
| `FLOW_BROWSER_CHANNEL` | `chrome` | `chrome`, `msedge` or `chromium` |

## Tools

| Tool | What it does |
|---|---|
| `flow_status` | Opens the Flow window and tells you if you are signed in |
| `flow_new_project` | Creates a project (optional title) |
| `flow_open_project` | Opens a project by id |
| `flow_list_media` | Lists videos, images and characters by title |
| `flow_set_settings` | Mode (video/image), ingredients/frames, 9:16 or 16:9, model, count; returns the credit cost |
| `flow_create_character` | Creates a reusable character from a reference image + name + description |
| `flow_generate` | Queues one generation, attaching characters/images by name |
| `flow_generate_batch` | Queues many generations in a row |
| `flow_wait` | Waits until nothing is generating; returns error messages |
| `flow_download` | Downloads items by title at `1080p` / `720p` / `270p` straight to a folder |
| `flow_close` | Closes the browser |

## Typical workflow

```text
flow_status                                  → sign in once if needed
flow_new_project { title: "My series" }
flow_create_character { name: "Captain Mouse", image_path: "/sheets/mouse.png", description: "..." }
flow_set_settings { mode: "video", sub_mode: "ingredients", aspect: "9:16", model: "Veo 3.1 - Lite", count: 1 }
flow_generate_batch { items: [
  { prompt: "Handmade stop-motion claymation ... the mouse waves ...", ingredients: ["Captain Mouse"] },
  { prompt: "...", ingredients: ["Captain Mouse"] }
]}
flow_wait { timeout_sec: 900 }
flow_list_media
flow_download { titles: ["Mouse waves in town square", "..."], resolution: "1080p", dest_dir: "/Users/me/Videos/ep01" }
```

## Prompt template for consistent clay / stop-motion series

Write the style first, every time, word for word; then subject, action, place, camera, light and negatives. Name characters by a fixed description that matches their reference sheet.

```text
Handmade stop-motion claymation, plasticine with fingerprints, felt fabrics, miniature tabletop set,
warm tungsten light with cool blue shadows, macro lens shallow depth of field, film grain,
12fps stop-motion movement. Vertical.
[SUBJECT: "the mouse with the faded beige cap"] [ACTION, one clear beat]
[PLACE] [CAMERA: slow push-in / crane down / static]
No dialogue, no speech, no text, no logos.
```

Tips:
- Keep **one action per 8-second clip**; describe the beginning and the end of the movement.
- Attach every character in the shot as an **ingredient**; refer to it with the same phrase each time.
- If Flow blocks a prompt (“third-party content”), drop the character ingredient and describe it in text, or rephrase.

## Limitations

- Depends on Flow's current UI labels (Spanish/English). If Google changes them, update `src/flow.js` (`L` patterns).
- `flow_list_media` reads titles Flow assigns automatically; use them with `flow_download`.
- 1080p upscaling takes a few minutes per clip; the tool waits for each one.

## License

MIT
