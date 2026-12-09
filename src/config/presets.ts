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
  params: PresetValues;
}

const POPULATION_FIELDS = [
  "population",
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

// Export field arrays for preset matching
export { POPULATION_FIELDS, VIRAL_FIELDS, COMMUNITY_FIELDS };

function loadPresets(
  group: Record<string, { label: string; params?: PresetValues }>,
  fields: string[],
): Preset[] {
  const defaults = DEFAULT_PARAMETERS as unknown as PresetValues;
  const presets: Preset[] = [];
  for (const [id, table] of Object.entries(group)) {
    const overrides = table.params ?? {};
    for (const key of Object.keys(overrides)) {
      // A misspelt key would otherwise be ignored without a trace.
      if (!fields.includes(key)) {
        throw new Error(`Preset "${id}" sets unknown field "${key}"`);
      }
    }
    // Fields a preset leaves out are held at their defaults.
    const params: PresetValues = {};
    for (const key of fields) {
      params[key] = overrides[key] ?? defaults[key];
    }
    presets.push({ id, label: table.label, params });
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

/**
 * The preset whose values all equal the current parameters, if any.
 * Only checks fields defined in the given fields array (the preset's group).
 * This ensures that changing fields in one group doesn't flip presets in another group.
 */
export function findMatchingPreset(
  presets: Preset[],
  params: Parameters,
  fields: string[],
): Preset | undefined {
  const current = params as unknown as PresetValues;
  const defaults = DEFAULT_PARAMETERS as unknown as PresetValues;

  return presets.find((preset) => {
    // Check only the fields relevant to this preset group
    return fields.every((key) => {
      // Apply the same conditional logic as applyPreset() for vaccines
      if (
        (key === "vaccine_doses_available" ||
          key === "vaccine_administration_rate") &&
        (params.vaccine_doses_available !== defaults.vaccine_doses_available ||
          params.vaccine_administration_rate !== defaults.vaccine_administration_rate)
      ) {
        // User has customized vaccines, don't require them to match
        return true;
      }

      // For other fields, check that current params match the preset
      return sameValue(current[key], preset.params[key]);
    });
  });
}

/**
 * Apply a preset to current parameters, with conditional logic for vaccines.
 * Vaccine fields (vaccine_doses_available, vaccine_administration_rate) are only
 * applied if they haven't been edited since the last preset was applied.
 * This allows population presets to scale vaccination parameters when switching
 * between population presets, while preserving any manual user adjustments.
 */
export function applyPreset(
  preset: Preset,
  currentParams: Parameters,
  lastAppliedPreset?: Preset,
): PresetValues {
  const result = { ...preset.params };
  const defaults = DEFAULT_PARAMETERS as unknown as PresetValues;

  // For population presets, only apply vaccine values if they haven't been edited
  // since the last preset was applied. We detect "not edited" by checking if
  // current values match the last preset's vaccine values (or defaults if no prior preset).
  if (lastAppliedPreset) {
    const lastVaccines = lastAppliedPreset.params as unknown as Record<
      string,
      number | undefined
    >;
    const dosesUnchanged =
      currentParams.vaccine_doses_available ===
      (lastVaccines.vaccine_doses_available ??
        defaults.vaccine_doses_available);
    const rateUnchanged =
      currentParams.vaccine_administration_rate ===
      (lastVaccines.vaccine_administration_rate ??
        defaults.vaccine_administration_rate);

    if (!dosesUnchanged || !rateUnchanged) {
      // User has edited vaccines since the last preset, don't override
      delete result.vaccine_doses_available;
      delete result.vaccine_administration_rate;
    }
  } else {
    // No prior preset; only apply vaccines if at their defaults
    if (
      currentParams.vaccine_doses_available !== defaults.vaccine_doses_available ||
      currentParams.vaccine_administration_rate !== defaults.vaccine_administration_rate
    ) {
      delete result.vaccine_doses_available;
      delete result.vaccine_administration_rate;
    }
  }

  return result;
}

