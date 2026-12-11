import { spawn } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = resolve(
  ROOT,
  process.env.REVIEW_OUTPUT_DIR ?? "build/review",
);
const FIGURES_DIR = join(OUTPUT_DIR, "figures");
const MODEL_DOC = join(ROOT, "docs/model.md");
const DEFAULT_REFERENCE_DOC = join(ROOT, "reference.docx");
const configuredReferenceDoc =
  process.env.REVIEW_REFERENCE_DOCX ??
  process.argv
    .find((arg) => arg.startsWith("--reference-doc="))
    ?.slice("--reference-doc=".length);
const REFERENCE_DOC = configuredReferenceDoc
  ? resolve(ROOT, configuredReferenceDoc)
  : (await exists(DEFAULT_REFERENCE_DOC) ? DEFAULT_REFERENCE_DOC : null);

const CHART_TIMEOUT = 120_000;

function normalizeText(value) {
  return value.replace(/\s+/g, " ").trim();
}

function markdownCell(value) {
  return normalizeText(value).replaceAll("|", "\\|");
}

function markdownTable(table) {
  const header = table.head.map(markdownCell);
  const separator = table.head.map(() => "---");
  const rows = table.body.map((row) => row.map(markdownCell));
  return [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
}

async function exists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

function startVite() {
  const server = spawn(
    "pnpm",
    ["exec", "vite", "--host", "127.0.0.1", "--port", "0"],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  return new Promise((resolveServer, reject) => {
    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      server.kill("SIGTERM");
      reject(new Error(`Timed out starting Vite.\n${output}`));
    }, 60_000);

    const onOutput = (chunk) => {
      output += chunk.toString();
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
      if (!match || settled) return;
      settled = true;
      clearTimeout(timeout);
      resolveServer({ server, url: match[0] });
    };

    server.stdout.on("data", onOutput);
    server.stderr.on("data", onOutput);
    server.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    server.on("exit", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(new Error(`Vite exited before starting (code ${code}).\n${output}`));
    });
  });
}

function stopVite(server) {
  if (server.exitCode === null) server.kill("SIGTERM");
}

async function extractText(page, selector) {
  return normalizeText(await page.locator(selector).innerText());
}

async function extractTables(page) {
  return page.locator("[data-review-table]").evaluateAll((sections) =>
    sections.map((section) => ({
      title: section.querySelector(".summary__title")?.textContent ?? "",
      head: Array.from(section.querySelectorAll("thead th")).map(
        (cell) => cell.textContent ?? "",
      ),
      body: Array.from(section.querySelectorAll("tbody tr")).map((row) =>
        Array.from(row.querySelectorAll("td")).map(
          (cell) => cell.textContent ?? "",
        ),
      ),
    })),
  );
}

async function captureCharts(page) {
  const charts = page.locator("[data-review-chart]");
  const count = await charts.count();
  const captured = [];

  for (let i = 0; i < count; i++) {
    const chart = charts.nth(i);
    const id = await chart.getAttribute("data-review-chart");
    if (!id) throw new Error(`Chart ${i} has no data-review-chart identifier`);

    const title =
      (await chart.getAttribute("data-review-title")) ??
      normalizeText(await chart.locator("h2, h3").first().innerText());
    if (!title) throw new Error(`Chart ${id} has no title`);

    const menuButton = chart.locator(".chart-menu-button").first();
    await menuButton.waitFor({ state: "visible", timeout: CHART_TIMEOUT });
    await chart.hover();
    await menuButton.click();
    const savePng = page.getByRole("menuitem", { name: "Save PNG" });
    await savePng.waitFor({ state: "visible", timeout: CHART_TIMEOUT });
    const filename = `${id}.png`;
    const downloadPromise = page.waitForEvent("download");
    await savePng.click();
    const download = await downloadPromise;
    await download.saveAs(join(FIGURES_DIR, filename));
    captured.push({ title, filename });
  }

  return captured;
}

async function writeMarkdown({ title, intro, sidebar, charts, tables }) {
  const model = await readFile(MODEL_DOC, "utf8");
  const chartMarkdown = charts
    .map(({ title: chartTitle, filename }) =>
      [`### ${chartTitle}`, `![${chartTitle}](figures/${filename})`].join("\n\n"),
    )
    .join("\n\n");
  const tableMarkdown = tables
    .map((table) => `### ${normalizeText(table.title)}\n\n${markdownTable(table)}`)
    .join("\n\n");

  const markdown = [
    `# ${title}`,
    intro,
    "## About this simulator",
    sidebar,
    "## Scenario used for charts and tables",
    "The simulator's configured default parameters were used, with vaccination enabled. Other intervention settings retain their configured defaults.",
    "## Incidence charts",
    chartMarkdown,
    "## Summary tables",
    tableMarkdown,
    "## Technical model description",
    model.trim().replace(/^# Model description\s*\n+/, ""),
    "",
  ].join("\n\n");

  await writeFile(join(OUTPUT_DIR, "review.md"), markdown);
}

async function runPandoc() {
  const args = [
    "review.md",
    "--from=gfm+tex_math_dollars",
    "--standalone",
    "--resource-path=.",
  ];
  if (REFERENCE_DOC) args.push(`--reference-doc=${REFERENCE_DOC}`);
  args.push("--output=review.docx");

  const { execFile } = await import("node:child_process");
  await new Promise((resolveProcess, reject) => {
    execFile("pandoc", args, { cwd: OUTPUT_DIR }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`Pandoc failed.\n${stdout}\n${stderr}`, { cause: error }));
      } else {
        resolveProcess();
      }
    });
  });
}

async function main() {
  await rm(OUTPUT_DIR, { recursive: true, force: true });
  await mkdir(FIGURES_DIR, { recursive: true });

  const { server, url } = await startVite();
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({
      viewport: { width: 1600, height: 1200 },
      deviceScaleFactor: 2,
    });
    await page.emulateMedia({ colorScheme: "light" });

    const reviewUrl = `${url}?vaccine_enabled=true`;
    await page.goto(reviewUrl, { waitUntil: "domcontentloaded" });
    await page
      .locator('[data-review-ready="true"]')
      .waitFor({ state: "attached", timeout: CHART_TIMEOUT });

    const title = await extractText(page, '[data-review="main-intro"] h1');
    const intro = await extractText(page, '[data-review="main-intro"] p');
    const sidebar = await extractText(page, '[data-review="sidebar-intro"]');
    const charts = await captureCharts(page);

    await page.goto(`${reviewUrl}#summary`, { waitUntil: "domcontentloaded" });
    await page
      .locator("[data-review-table]")
      .first()
      .waitFor({ state: "visible", timeout: CHART_TIMEOUT });
    const tables = await extractTables(page);

    await writeMarkdown({ title, intro, sidebar, charts, tables });
    await runPandoc();

    console.log(`Wrote ${relative(ROOT, join(OUTPUT_DIR, "review.docx"))}`);
    console.log(`Markdown and figures are in ${relative(ROOT, OUTPUT_DIR)}`);
    if (!REFERENCE_DOC) {
      console.warn(
        "No reference DOCX configured; set REVIEW_REFERENCE_DOCX to apply a Word template.",
      );
    }
  } finally {
    await browser?.close();
    stopVite(server);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
