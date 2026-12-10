import { parse } from "smol-toml";
import presetsToml from "./presets.toml?raw";
import type { Parameters } from "../composables/useParams";
import { DEFAULT_PARAMETERS } from "./uiConfig";

// Preset fields are numbers, or one number per age group.
type PresetValue = number | number[];
type PresetValues = Record<string, PresetValue>;

export interface Preset {
  id: string;
  label: string;
  // The preset is selected when all of these match the parameters.
  params: PresetValues;
  // Set along with `params`, but only while they still hold some preset's
  // values, so a value edited by hand survives a preset change. They live
  // outside the group's "Advanced settings" and never affect which preset
  // is selected.
  linked: PresetValues;
}

const POPULATION_FIELDS = ["population"];

const POPULATION_LINKED_FIELDS = [
  "vaccine_doses_available",
  "vaccine_administration_rate",
];

const VIRAL_FIELDS = [
  "r0",
  "latent_period",
  "infectious_period",
  "p_symp_given_inf",
  "p_hosp_given_symp",
  "p_death_given_hosp",
];

const COMMUNITY_FIELDS = ["community_effectiveness"];

function loadPresets(
  group: Record<string, { label: string; params?: PresetValues }>,
  fields: string[],
  linkedFields: string[] = [],
): Preset[] {
  const defaults = DEFAULT_PARAMETERS as unknown as PresetValues;
  const presets: Preset[] = [];
  for (const [id, table] of Object.entries(group)) {
    const overrides = table.params ?? {};
    for (const key of Object.keys(overrides)) {
      // A misspelt key would otherwise be ignored without a trace.
      if (!fields.includes(key) && !linkedFields.includes(key)) {
        throw new Error(`Preset "${id}" sets unknown field "${key}"`);
      }
    }
    // Fields a preset leaves out are held at their defaults.
    const params: PresetValues = {};
    for (const key of fields) {
      params[key] = overrides[key] ?? defaults[key];
    }
    const linked: PresetValues = {};
    for (const key of linkedFields) {
      linked[key] = overrides[key] ?? defaults[key];
    }
    presets.push({ id, label: table.label, params, linked });
  }
  return presets;
}

// Parse once at module load
const allPresets = parse(presetsToml) as Record<
  string,
  Record<string, { label: string; params?: PresetValues }>
>;

export const POPULATION_PRESETS = loadPresets(
  allPresets.population,
  POPULATION_FIELDS,
  POPULATION_LINKED_FIELDS,
);

export const VIRAL_PRESETS = loadPresets(allPresets.viral, VIRAL_FIELDS);

export const COMMUNITY_PRESETS = loadPresets(
  allPresets.community,
  COMMUNITY_FIELDS,
);

// Values that went through the URL or a slider can differ from the TOML
// literal by float noise.
const TOLERANCE = 1e-9;

function sameValue(a: PresetValue, b: PresetValue): boolean {
  const left = [a].flat();
  const right = [b].flat();
  return (
    left.length === right.length &&
    left.every((value, i) => Math.abs(value - right[i]) <= TOLERANCE)
  );
}

function matchesAll(values: PresetValues, current: PresetValues): boolean {
  return Object.entries(values).every(([key, value]) =>
    sameValue(current[key], value),
  );
}

/** The preset whose `params` all equal the current parameters, if any. */
export function findMatchingPreset(
  presets: Preset[],
  params: Parameters,
): Preset | undefined {
  const current = params as unknown as PresetValues;
  return presets.find((preset) => matchesAll(preset.params, current));
}

/**
 * The values to write when `preset` is picked. Its linked fields are left
 * out when the user has edited them, which is judged from the parameters
 * alone (they no longer equal any preset's linked values), so a reload, a
 * reset or an import cannot leave the answer out of date.
 */
export function presetValuesToApply(
  preset: Preset,
  presets: Preset[],
  params: Parameters,
): PresetValues {
  const current = params as unknown as PresetValues;
  const linkedUntouched = presets.some((candidate) =>
    matchesAll(candidate.linked, current),
  );
  if (!linkedUntouched) return { ...preset.params };
  return { ...preset.params, ...preset.linked };
}
