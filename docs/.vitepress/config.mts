import { defineConfig } from "vitepress";

export default defineConfig({
  title: "CDC Pandemic Influenza Simulator",
  description: "Documentation for pandemic-flu-simulator",
  base: process.env.DOCS_BASE_PATH ?? "/",
  markdown: {
    math: true,
  },
  themeConfig: {
    outline: "deep",
    sidebar: [
      { text: "Introduction", link: "/" },
      { text: "Model description", link: "/model" },
      { text: "Model verification", link: "/verification" },
    ],
    socialLinks: [
      {
        icon: "github",
        link: "https://github.com/CDCgov/pandemic-flu-simulator",
      },
    ],
  },
});
