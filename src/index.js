#!/usr/bin/env node
// flow-mcp: an MCP server that drives Google Flow (flow.google.com) in a real
// Chrome window, so an AI agent can create characters, queue generations and
// download results (including 1080p upscales) straight to disk.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as flow from "./flow.js";

const server = new McpServer({ name: "flow-mcp", version: "0.1.0" });
const ok = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
const wrap = (fn) => async (args) => {
  try { return ok(await fn(args)); }
  catch (e) { return { isError: true, content: [{ type: "text", text: String(e?.message || e) }] }; }
};

server.tool("flow_status",
  "Open (or reuse) the Flow browser window and report whether you are signed in. On first use, sign in to Google in the window that opens; the login is kept in a local profile.",
  {}, wrap(() => flow.status()));

server.tool("flow_new_project", "Create a new Flow project, optionally with a title.",
  { title: z.string().optional() }, wrap(({ title }) => flow.newProject(title)));

server.tool("flow_open_project", "Open an existing Flow project by its id (the part after /project/ in the URL).",
  { project_id: z.string() }, wrap(({ project_id }) => flow.openProject(project_id)));

server.tool("flow_list_media", "List the videos, images and characters in the open project by title.",
  {}, wrap(() => flow.listMedia()));

server.tool("flow_set_settings",
  "Set the generation panel: mode (video|image), sub_mode (ingredients|frames), aspect (9:16|16:9), model (e.g. 'Veo 3.1 - Lite', 'Nano Banana Pro'), count (1-4). Returns the credit cost Flow shows.",
  {
    mode: z.enum(["video", "image"]).optional(),
    sub_mode: z.enum(["ingredients", "frames"]).optional(),
    aspect: z.enum(["9:16", "16:9"]).optional(),
    model: z.string().optional(),
    count: z.number().int().min(1).max(4).optional(),
  },
  wrap(({ mode, sub_mode, aspect, model, count }) => flow.setSettings({ mode, subMode: sub_mode, aspect, model, count })));

server.tool("flow_create_character",
  "Create a reusable character in the open project from a reference image (e.g. a turnaround sheet), with a name and a description.",
  { name: z.string(), description: z.string().optional(), image_path: z.string() },
  wrap(({ name, description, image_path }) => flow.createCharacter({ name, description, imagePath: image_path })));

server.tool("flow_generate",
  "Queue one generation in the open project with the current settings. `ingredients` are names of characters or uploaded images to attach. Returns right away; call flow_wait to wait for it.",
  { prompt: z.string(), ingredients: z.array(z.string()).optional() },
  wrap(({ prompt, ingredients }) => flow.generate({ prompt, ingredients })));

server.tool("flow_generate_batch",
  "Queue several generations in a row (one per item). Each item: { prompt, ingredients? }.",
  { items: z.array(z.object({ prompt: z.string(), ingredients: z.array(z.string()).optional() })) },
  wrap(async ({ items }) => { const out = []; for (const it of items) out.push(await flow.generate(it)); return out; }));

server.tool("flow_wait", "Wait until no generation in the project is still in progress; reports any error messages shown.",
  { timeout_sec: z.number().int().optional() }, wrap(({ timeout_sec }) => flow.waitIdle(timeout_sec)));

server.tool("flow_download",
  "Download media by title, saving files directly to dest_dir. resolution: '1080p' (upscaled, video), '720p' (original), '270p' (GIF) or the image sizes Flow offers.",
  { titles: z.array(z.string()), resolution: z.string().optional(), dest_dir: z.string().optional(), timeout_sec: z.number().int().optional() },
  wrap(({ titles, resolution, dest_dir, timeout_sec }) => flow.download({ titles, resolution, destDir: dest_dir, timeoutSec: timeout_sec })));

server.tool("flow_close", "Close the Flow browser window.", {}, wrap(() => flow.close()));

await server.connect(new StdioServerTransport());
