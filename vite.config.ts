import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import MarkdownIt from "markdown-it";
import { katex } from "@mdit/plugin-katex";
import { slugify } from "./src/utils/slugify";

function gitCommit(): string {
  try {
    return execSync("git rev-parse --short HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

// Must match the URL in loadWasm() (src/composables/useParams.ts). Fixed, not
// taken from the checkout directory, so the build works wherever it is cloned.
const WASM_OUT_DIR = "pandemic-flu-simulator";

function cfasimWasm(modelDir = "model"): Plugin {
  return {
    name: "cfasim-wasm",
    configResolved(config) {
      const outDir = resolve(config.root, "public", "wasm", WASM_OUT_DIR);
      execSync(`wasm-pack build ${modelDir} --target web --out-dir ${outDir}`, {
        cwd: config.root,
        stdio: "inherit",
      });
    },
  };
}

// Imports a Markdown file as a rendered HTML string. Math is rendered to
// KaTeX markup at build time, so the browser only needs katex's stylesheet.
function markdownHtml(): Plugin {
  const md = new MarkdownIt({ html: true, linkify: true }).use(katex, {
    throwOnError: true,
  });

  // Repeated headings get -1, -2 suffixes (as markdown-it-anchor does), and
  // every heading below the title ends with a link to itself.
  md.core.ruler.push("heading_ids", (state) => {
    const usedIds = new Set<string>();
    for (let i = 0; i < state.tokens.length; i++) {
      const token = state.tokens[i];
      if (token.type !== "heading_open") continue;
      const inline = state.tokens[i + 1];
      const text =
        inline.children
          ?.filter(
            (child) => child.type === "text" || child.type === "code_inline",
          )
          .map((child) => child.content)
          .join("") ?? "";
      const slug = slugify(text);
      let id = slug;
      for (let suffix = 1; usedIds.has(id); suffix++) {
        id = `${slug}-${suffix}`;
      }
      usedIds.add(id);
      token.attrSet("id", id);
      // Focusable from script, so following a link moves keyboard focus too.
      token.attrSet("tabindex", "-1");

      if (token.tag === "h1") continue;
      const anchorOpen = new state.Token("link_open", "a", 1);
      anchorOpen.attrSet("class", "header-anchor");
      anchorOpen.attrSet("href", `#${id}`);
      anchorOpen.attrSet("aria-label", `Link to "${text}"`);
      const anchorClose = new state.Token("link_close", "a", -1);
      inline.children?.push(anchorOpen, anchorClose);
    }
  });

  const renderLink = md.renderer.rules.link_open;
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (/^https?:\/\//.test(token.attrGet("href") ?? "")) {
      token.attrSet("target", "_blank");
      token.attrSet("rel", "noopener noreferrer");
    }
    return renderLink
      ? renderLink(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
  };

  return {
    name: "markdown-html",
    load(id) {
      if (!id.endsWith(".md")) return null;
      const html = md.render(readFileSync(id, "utf8"));
      return `export default ${JSON.stringify(html)};`;
    },
  };
}

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  define: {
    __GIT_COMMIT__: JSON.stringify(gitCommit()),
    __GIT_TAG__: JSON.stringify(process.env.GIT_TAG ?? ""),
    __SOURCE_URL__: JSON.stringify(
      process.env.SOURCE_URL ?? "https://github.com/CDCgov/pandemic-flu-simulator",
    ),
    __CONTACT_EMAIL__: JSON.stringify(
      process.env.CONTACT_EMAIL ?? "Contact.CFA@cdc.gov",
    ),
    __BEHIND_THE_MODEL_URL__: JSON.stringify(
      process.env.BEHIND_THE_MODEL_URL ?? "",
    ),
  },
  plugins: [vue(), cfasimWasm(), markdownHtml()],
});
