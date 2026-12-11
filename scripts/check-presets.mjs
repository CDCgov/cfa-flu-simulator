import { readFileSync } from "node:fs";
import { parse } from "smol-toml";

const presets = parse(readFileSync("src/config/presets.toml", "utf8"));
const groups = Object.entries(presets);

if (groups.length === 0) {
  throw new Error("presets.toml contains no preset groups");
}

for (const [group, entries] of groups) {
  if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
    throw new Error(`Preset group "${group}" must be a table`);
  }

  let inheritsDefaults = false;
  for (const [id, preset] of Object.entries(entries)) {
    if (!preset || typeof preset !== "object" || Array.isArray(preset)) {
      throw new Error(`Preset "${group}.${id}" must be a table`);
    }
    const params = preset.params;
    if (params === undefined) {
      inheritsDefaults = true;
    } else if (!params || typeof params !== "object" || Array.isArray(params)) {
      throw new Error(`Preset "${group}.${id}" params must be a table`);
    } else if (Object.keys(params).length === 0) {
      inheritsDefaults = true;
    }
  }

  if (!inheritsDefaults) {
    console.error(`${group}: no preset inherits all defaults`);
    process.exitCode = 1;
  }
}
