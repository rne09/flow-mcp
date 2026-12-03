// Browser driver for Google Flow (flow.google.com), built on Playwright.
// It drives a real Chrome window with a persistent profile, so you log in once
// and every later session reuses that login. Selectors rely on aria-labels and
// visible text; Flow's UI is matched in both Spanish and English.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const FLOW = "https://flow.google.com";
const PROFILE = process.env.FLOW_PROFILE_DIR || path.join(os.homedir(), ".flow-mcp", "profile");
const CHANNEL = process.env.FLOW_BROWSER_CHANNEL || "chrome"; // chrome | msedge | chromium
const DEFAULT_DOWNLOADS = process.env.FLOW_DOWNLOAD_DIR || path.join(os.homedir(), "Downloads", "flow-mcp");

// Bilingual label patterns (es / en).
const L = {
  newProject: /Nuevo proyecto|New project/i,
  addIngredients: /Añadir ingredientes|Add ingredients/i,
  addToPrompt: /Añadir .*a la petición|Añadir a petición|Add .*to prompt/i,
  settings: /Activador de ajustes|Settings toggle/i,
  promptBox: /¿Qué quieres crear\?|What do you want to create\?/i,
  download: /Descargar contenido multimedia|Download media/i,
  downloaded: /se ha descargado|has been downloaded|downloaded/i,
  upscaling: /Mejorando la resolución|Upscaling/i,
  close: /^(Cerrar|Close)$/i,
  upload: /^(upload )?(Subir|Upload)$/i,
  done: /^(Hecho|Done)$/i,
  editName: /Editar nombre|Edit name/i,
  personality: /Personalidad del personaje|Character personality/i,
  characterPrompt: /Describe tu personaje|Describe your character/i,
  error: /no puedo generar|can't generate|couldn't generate/i,
};

let ctx = null;
let page = null;

export async function browser() {
  if (ctx && page && !page.isClosed()) return page;
  fs.mkdirSync(PROFILE, { recursive: true });
  ctx = await chromium.launchPersistentContext(PROFILE, {
    channel: CHANNEL,
    headless: false,
    acceptDownloads: true,
    viewport: { width: 1440, height: 900 },
  });
  page = ctx.pages()[0] || (await ctx.newPage());
  return page;
}

export async function close() {
  if (ctx) await ctx.close();
  ctx = null; page = null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function status() {
  const p = await browser();
  if (!p.url().startsWith(FLOW)) await p.goto(FLOW, { waitUntil: "domcontentloaded" });
  await sleep(2500);
  const signedIn = await p.getByRole("button", { name: L.newProject }).count().catch(() => 0);
  return { url: p.url(), signedIn: signedIn > 0, profile: PROFILE };
}

export async function openProject(id) {
  const p = await browser();
  await p.goto(`${FLOW}/project/${id}`, { waitUntil: "domcontentloaded" });
  await sleep(3000);
  return p.url();
}

export async function newProject(title) {
  const p = await browser();
  await p.goto(FLOW, { waitUntil: "domcontentloaded" });
  await p.getByRole("button", { name: L.newProject }).first().click();
  await p.waitForURL(/\/project\//);
  await sleep(2000);
  if (title) {
    const t = p.getByRole("textbox", { name: /Texto editable|Editable text/i }).first();
    await t.click({ clickCount: 3 });
    await t.fill(title);
    await t.press("Enter");
  }
  return { url: p.url(), id: p.url().split("/project/")[1]?.split("/")[0] };
}

function projectId(p) {
  return p.url().split("/project/")[1]?.split("/")[0];
}

// Lists generated media (videos and images) on the project page by their titles.
export async function listMedia() {
  const p = await browser();
  const id = projectId(p);
  if (!id) throw new Error("Open a project first (flow_open_project).");
  if (p.url().includes("/edit/") || p.url().includes("/character")) await openProject(id);
  return p.evaluate(() => {
    const out = [];
    document.querySelectorAll('[role="group"], group').forEach(() => {});
    document.querySelectorAll("img").forEach((img) => {
      const alt = img.getAttribute("alt") || "";
      if (!/Miniatura|thumbnail/i.test(alt)) return;
      let el = img; let title = "";
      for (let i = 0; i < 8 && el; i++) { el = el.parentElement; const t = el?.getAttribute?.("aria-label") || ""; if (t) { title = t; break; } }
      const kind = /vídeo|video/i.test(alt) ? "video" : /personaje|character/i.test(alt) ? "character" : "image";
      if (title) out.push({ title, kind });
    });
    const seen = new Set();
    return out.filter((x) => (seen.has(x.title) ? false : seen.add(x.title)));
  });
}

async function promptBox(p) {
  return p.getByRole("textbox", { name: L.promptBox }).last();
}

// Configure the generation panel: mode, sub-mode, aspect, model, count.
export async function setSettings({ mode, subMode, aspect, model, count }) {
  const p = await browser();
  await p.getByRole("button", { name: L.settings }).last().click();
  await sleep(600);
  const radio = async (name) => { const r = p.getByRole("radio", { name }); if (await r.count()) await r.first().click(); await sleep(300); };
  if (mode) await radio(mode === "image" ? /Imagen|Image/i : /Vídeo|Video/i);
  if (subMode) await radio(subMode === "frames" ? /Fotogramas|Frames/i : /Ingredientes|Ingredients/i);
  if (aspect) await radio(new RegExp(aspect.replace(":", ":")));
  if (count) await radio(new RegExp(`^x${count}$`));
  if (model) {
    await p.getByRole("button", { name: /Seleccionar familia de modelos|Select model/i }).last().click().catch(() => {});
    await sleep(500);
    await p.getByRole("menuitem", { name: new RegExp(model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }).first().click();
  }
  await sleep(300);
  const cost = await p.locator("text=/consumirá|will use/i").first().textContent().catch(() => null);
  await p.keyboard.press("Escape");
  return { cost };
}

async function addIngredients(p, names) {
  if (!names?.length) return;
  await p.getByRole("button", { name: L.addIngredients }).last().click();
  await sleep(800);
  for (let i = 0; i < names.length; i++) {
    const opt = p.getByRole("option", { name: new RegExp("^" + names[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) });
    if (!(await opt.count())) throw new Error(`Ingredient not found: ${names[i]}`);
    await opt.first().click({ modifiers: i === 0 ? [] : ["Meta"] });
    await sleep(250);
  }
  const add = p.getByRole("button", { name: L.addToPrompt });
  if (await add.count()) await add.first().click().catch(() => {});
  await sleep(600);
}

// Submits one generation. Returns immediately (Flow runs it in the background).
export async function generate({ prompt, ingredients = [] }) {
  const p = await browser();
  await addIngredients(p, ingredients);
  const box = await promptBox(p);
  await box.click();
  await box.fill(prompt);
  await box.press("Enter");
  await sleep(1500);
  return { submitted: true };
}

// Waits until no generation shows a progress percentage. Reports errors.
export async function waitIdle(timeoutSec = 600) {
  const p = await browser();
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutSec * 1000) {
    const busy = await p.evaluate(() => /\n\d{1,2} ?%\n/.test(document.body.innerText));
    if (!busy) break;
    await sleep(4000);
  }
  const errors = await p.evaluate(() => (document.body.innerText.match(/Error\n[^\n]+/g) || []).slice(0, 10));
  return { idle: true, seconds: Math.round((Date.now() - t0) / 1000), errors };
}

// Downloads media by title at a given resolution, saving straight to destDir.
// For video, "1080p" triggers Flow's upscale and waits for it.
export async function download({ titles, resolution = "1080p", destDir = DEFAULT_DOWNLOADS, timeoutSec = 600 }) {
  const p = await browser();
  fs.mkdirSync(destDir, { recursive: true });
  const id = projectId(p);
  const results = [];
  for (const title of titles) {
    try {
      // Open the editor for this item via its thumbnail, or switch via the strip.
      let strip = p.locator(`button.thumbnail-button[aria-label="${title}"]`);
      if (!(await strip.count())) {
        if (!p.url().includes("/project/")) await openProject(id);
        const thumb = p.locator(`[aria-label="${title}"] img`).first();
        await thumb.scrollIntoViewIfNeeded();
        await thumb.click();
        await p.waitForURL(/\/edit\//, { timeout: 15000 });
        await sleep(2500);
      } else {
        await strip.first().click();
        await sleep(2500);
      }
      const dlPromise = p.waitForEvent("download", { timeout: timeoutSec * 1000 });
      await p.getByRole("button", { name: L.download }).first().click();
      await sleep(700);
      await p.getByRole("menuitem", { name: new RegExp(resolution, "i") }).first().click();
      const dl = await dlPromise;
      const file = path.join(destDir, dl.suggestedFilename());
      await dl.saveAs(file);
      results.push({ title, file });
      const close = p.getByRole("button", { name: L.close });
      if (await close.count()) await close.first().click().catch(() => {});
      await sleep(1200);
    } catch (e) {
      results.push({ title, error: String(e.message || e) });
    }
  }
  return results;
}

// Creates a reusable character from a reference sheet image.
export async function createCharacter({ name, description, imagePath }) {
  const p = await browser();
  const id = projectId(p);
  if (!id) throw new Error("Open a project first.");
  await p.goto(`${FLOW}/project/${id}/character`, { waitUntil: "domcontentloaded" });
  await sleep(2500);
  const chooser = p.waitForEvent("filechooser");
  await p.getByRole("button", { name: L.upload }).first().click();
  (await chooser).setFiles(imagePath);
  await p.waitForURL(/\/character\/[0-9a-f-]+/, { timeout: 30000 });
  await sleep(3000);
  if (description) {
    const box = p.getByRole("textbox", { name: L.personality });
    await box.click(); await box.fill(description);
  }
  if (name) {
    await p.getByRole("button", { name: L.editName }).click();
    await p.keyboard.type(name); await p.keyboard.press("Enter");
  }
  await sleep(1500);
  await p.getByRole("button", { name: L.done }).first().click();
  await sleep(1500);
  return { name, url: p.url() };
}
