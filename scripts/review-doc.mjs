import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { createServer } from "vite";

const OUTPUT_DIR = "build/review";
const UI_TEXT = JSON.parse(readFileSync("src/config/ui-text.json", "utf8"));

// The scenario the charts and tables show: the defaults plus these parameters.
const SCENARIO_QUERY = "?vaccine_enabled=true";

// Narrow enough that every chart grid is a single column, so all figures
// share one width and their text is the same size in the document.
const VIEWPORT = { width: 1100, height: 1200 };

// Fails on a renamed or removed key, so it cannot reach the document as
// "undefined".
function uiText(key) {
  let value = UI_TEXT;
  for (const part of key.split(".")) value = value?.[part];
  if (typeof value !== "string") {
    throw new Error(`src/config/ui-text.json has no "${key}"`);
  }
  return value;
}

function clean(text) {
  return text.replace(/\s+/g, " ").trim();
}

function markdownRow(cells) {
  const escaped = cells.map((cell) => clean(cell).replaceAll("|", "\\|"));
  return `| ${escaped.join(" | ")} |`;
}

function markdownTable([head, ...body]) {
  const separator = head.map(() => "---");
  return [head, separator, ...body].map(markdownRow).join("\n");
}

async function captureCharts(page) {
  const charts = [];
  for (const chart of await page.locator("[data-review-chart]").all()) {
    const title = clean(await chart.locator("h2, h3").innerText());
    // The heading of the section a set of charts sits under, if it has one.
    const group = await chart.evaluate(
      (element) =>
        element.closest("section:has(> h1)")?.querySelector("h1").textContent,
    );
    const file = `figures/${await chart.getAttribute("data-review-chart")}.png`;
    await chart.locator(".line-chart-wrapper > svg").screenshot({
      path: `${OUTPUT_DIR}/${file}`,
      // Each heading overlaps the top few pixels of its chart.
      style: "h2, h3 { visibility: hidden }",
    });
    charts.push({ title, file, group });
  }
  return charts;
}

// The summary tab stays mounted while hidden, so its text is readable from
// the charts tab.
async function readNotes(page) {
  const notes = await page.locator(".summary > p").allTextContents();
  return notes.map(clean);
}

function readTables(page) {
  return page.locator(".summary__section").evaluateAll((sections) =>
    sections.map((section) => ({
      title: section.querySelector(".summary__title").textContent,
      rows: Array.from(section.querySelectorAll("tr"), (row) =>
        Array.from(row.children, (cell) => cell.textContent),
      ),
    })),
  );
}

async function readApp(url) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      colorScheme: "light",
    });
    await page.goto(url + SCENARIO_QUERY);
    await page.locator("[data-review-chart]").first().waitFor();
    const app = {
      scenario: await page.locator(".results__header > *").allInnerTexts(),
      charts: await captureCharts(page),
      notes: await readNotes(page),
      tables: await readTables(page),
    };
    if (app.tables.length === 0) throw new Error("Found no summary tables");
    return app;
  } finally {
    await browser.close();
  }
}

function toMarkdown({ scenario, charts, notes, tables }) {
  const blocks = [
    uiText("intro"),
    "# About this simulator",
    uiText("sidebar.intro"),
  ];
  // Each sidebar group's heading, then the rest of its text.
  for (const { heading, ...rest } of Object.values(UI_TEXT.sidebar.groups)) {
    blocks.push(`## ${heading}`, ...Object.values(rest));
  }
  blocks.push(
    "# Scenario used for charts and tables",
    ...scenario.map(clean),
    `# ${uiText("tabs.charts")}`,
  );
  let currentGroup;
  for (const { title, file, group } of charts) {
    if (group && group !== currentGroup) blocks.push(`## ${clean(group)}`);
    currentGroup = group;
    blocks.push(`${group ? "###" : "##"} ${title}`, `![${title}](${file})`);
  }
  blocks.push(`# ${uiText("tabs.summary")}`, ...notes);
  for (const { title, rows } of tables) {
    blocks.push(`## ${clean(title)}`, markdownTable(rows));
  }
  return blocks.join("\n\n") + "\n";
}

rmSync(OUTPUT_DIR, { recursive: true, force: true });
mkdirSync(`${OUTPUT_DIR}/figures`, { recursive: true });

const server = await createServer({
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "warn",
});
await server.listen();
let app;
try {
  app = await readApp(server.resolvedUrls.local[0]);
} finally {
  await server.close();
}

writeFileSync(`${OUTPUT_DIR}/review.md`, toMarkdown(app));

const commit = execFileSync("git", ["describe", "--always", "--dirty"])
  .toString()
  .trim();
const today = new Date().toISOString().slice(0, 10);

// docs/model.md follows the generated sections as a second input. Extra
// arguments go to pandoc, e.g. --reference-doc=template.docx
execFileSync(
  "pandoc",
  [
    `${OUTPUT_DIR}/review.md`,
    "docs/model.md",
    "--from=gfm+tex_math_dollars",
    `--resource-path=${OUTPUT_DIR}`,
    `--metadata=title:${uiText("title")}`,
    `--metadata=subtitle:${uiText("links.source_code")} at ${commit}`,
    `--metadata=date:${today}`,
    `--output=${OUTPUT_DIR}/review.docx`,
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
console.log(`Wrote ${OUTPUT_DIR}/review.docx`);
