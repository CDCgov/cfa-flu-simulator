import {
  inject,
  provide,
  reactive,
  ref,
  toRaw,
  watch,
  type InjectionKey,
  type Ref,
} from "vue";
import { jsonCodec, useUrlParams, type ParamCodec } from "cfasim-ui/shared";
import { allFields, DEFAULT_PARAMETERS, rangePairs } from "../config/uiConfig";

// A scalar means All Ages; a vector means separately editable age groups.
export type AgeValue = number | number[];

const AGE_FIELDS = [
  "p_symp_given_inf",
  "p_hosp_given_symp",
  "p_death_given_hosp",
] as const;
type AgeField = (typeof AGE_FIELDS)[number];

// Flat frontend schema mirrors Rust except for the age-group fields.
// Mitigation fields are prefixed (vaccine_, antivirals_, community_)
// so the whole object round-trips through URL query strings.
export interface Parameters extends Record<AgeField, AgeValue> {
  n: number;
  days: number;
  population: number;
  population_fraction_labels: string[];
  population_fractions: number[];
  contact_matrix: number[];
  initial_infections: number;
  fraction_initial_immune: number;
  r0: number;
  latent_period: number;
  infectious_period: number;
  inf_hosp_delay: number;
  inf_death_delay: number;

  vaccine_enabled: boolean;
  vaccine_doses: number;
  vaccine_start: number;
  vaccine_dose2_delay: number;
  vaccine_p_get_2_doses: number;
  vaccine_administration_rate: number;
  vaccine_doses_available: number;
  vaccine_ramp_up: number;
  vaccine_ve_s: number;
  vaccine_ve_i: number;
  vaccine_ve_p: number;
  vaccine_ve_2s: number;
  vaccine_ve_2i: number;
  vaccine_ve_2p: number;

  antivirals_enabled: boolean;
  antivirals_fraction_outpatient: number;
  antivirals_fraction_inpatient: number;
  antivirals_ave_i: number;
  antivirals_ave_p_hosp: number;
  antivirals_ave_p_death: number;

  community_enabled: boolean;
  community_start: number;
  community_duration: number;
  community_effectiveness: number[];
}

type WasmParameters = Omit<Parameters, AgeField> & Record<AgeField, number[]>;

export function expandAgeValue(value: AgeValue, n: number): number[] {
  return Array.isArray(value) ? value : Array<number>(n).fill(value);
}

export function toWasmParameters(params: Parameters): WasmParameters {
  const { n } = params;
  return {
    ...params,
    p_symp_given_inf: expandAgeValue(params.p_symp_given_inf, n),
    p_hosp_given_symp: expandAgeValue(params.p_hosp_given_symp, n),
    p_death_given_hosp: expandAgeValue(params.p_death_given_hosp, n),
  };
}

export type MitigationLabel = "Unmitigated" | "Mitigated";
export type OutputTypeLabel =
  | "InfectionIncidence"
  | "SymptomaticIncidence"
  | "HospitalIncidence"
  | "DeathIncidence";

export interface OutputItemGrouped {
  time: number;
  grouped_values: number[];
}

export interface ModelOutputExport {
  output: Record<MitigationLabel, Record<OutputTypeLabel, OutputItemGrouped[]>>;
  mitigation_types: MitigationLabel[];
  output_types: OutputTypeLabel[];
}

export interface WasmModel {
  run: () => ModelOutputExport;
  free: () => void;
}

export interface WasmModule {
  default: () => Promise<unknown>;
  SEIRModelUnified: new (params: WasmParameters) => WasmModel;
}

export { loadWasm };

let wasmPromise: Promise<WasmModule> | null = null;

function loadWasm(): Promise<WasmModule> {
  if (!wasmPromise) {
    // Fully-qualified URL so Vite skips its resolver (files under /public/
    // cannot be imported via bare paths from source code).
    const base = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "") + "/";
    const url = `${window.location.origin}${base}wasm/cfa-flu-simulator/cfa_flu_simulator.js`;
    wasmPromise = (async () => {
      const mod = (await import(/* @vite-ignore */ url)) as WasmModule;
      await mod.default();
      return mod;
    })();
  }
  return wasmPromise;
}

export interface ParamsStore {
  params: Parameters;
  ready: Ref<boolean>;
  reset: () => void;
  /** Plain (non-reactive) copy of the current parameters. */
  exportParams: () => Parameters;
  /**
   * Replace the current parameters with `input` layered over the defaults.
   * Unknown keys and values of the wrong type are dropped. Throws if the
   * input is not an object or contains no recognised parameters.
   */
  importParams: (input: unknown) => void;
}

const ParamsKey: InjectionKey<ParamsStore> = Symbol("params");

function isAgeField(key: keyof Parameters): key is AgeField {
  return AGE_FIELDS.some((field) => field === key);
}

function isAgeValue(value: unknown, n: number): value is AgeValue {
  if (Array.isArray(value)) {
    return value.length === n && value.every(Number.isFinite);
  }
  return typeof value === "number" && Number.isFinite(value);
}

const ageValueCodec: ParamCodec = {
  serialize: jsonCodec.serialize,
  deserialize(raw) {
    // Older links used comma-separated vectors without brackets.
    const json =
      raw.includes(",") && !raw.trimStart().startsWith("[") ? `[${raw}]` : raw;
    const value = jsonCodec.deserialize(json);
    if (!isAgeValue(value, DEFAULT_PARAMETERS.n)) {
      throw new Error("Expected a number or one number per age group");
    }
    return value;
  },
};

const AGE_CODECS = Object.fromEntries(
  AGE_FIELDS.map((key) => [key, ageValueCodec]),
);

function sameShape(value: unknown, reference: unknown): boolean {
  if (Array.isArray(reference)) {
    return (
      Array.isArray(value) &&
      value.every((v) => typeof v === typeof reference[0])
    );
  }
  return typeof value === typeof reference;
}

export function mergeImported(
  input: unknown,
  defaults: Parameters,
): Parameters {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Parameters file must contain a JSON object");
  }
  const source = input as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...structuredClone(defaults) };
  const n = typeof source.n === "number" ? source.n : defaults.n;
  let accepted = 0;
  for (const key of Object.keys(defaults) as (keyof Parameters)[]) {
    const value = source[key];
    const valid = isAgeField(key)
      ? isAgeValue(value, n)
      : sameShape(value, defaults[key]);
    if (!valid) continue;
    merged[key] = structuredClone(value);
    accepted++;
  }
  if (accepted === 0) {
    throw new Error("No recognised parameters found in file");
  }
  return merged as unknown as Parameters;
}

// Keys omitted from URL sync: structural/UI-only fields the user never edits.
const URL_IGNORE: (keyof Parameters)[] = ["n", "population_fraction_labels"];

// Only exposed for a 2-dose vaccine; held at defaults otherwise so a
// single-dose link doesn't carry inert query params.
const TWO_DOSE_ONLY = Object.entries(allFields())
  .filter(([, cfg]) => cfg.show_when_doses_2)
  .map(([path]) => path as keyof Parameters);

// Pairs sharing a two-handle slider. reka-ui sorts handle values, so an
// out-of-order pair would swap on first interaction; the second dose is
// raised to meet the first instead, before it can reach a slider.
const DOSE_PAIRS = rangePairs() as [keyof Parameters, keyof Parameters][];

export function createParamsStore(): ParamsStore {
  const params = reactive<Parameters>(structuredClone(DEFAULT_PARAMETERS));
  const ready = ref(false);

  const { hydrate, reset: resetUrl } = useUrlParams(
    params,
    DEFAULT_PARAMETERS,
    { ignore: URL_IGNORE, codecs: AGE_CODECS },
  );

  // Values parked while the vaccine is single-dose, so the fields can be
  // cleared from the URL without losing what the user typed.
  let stashed: Record<string, unknown> | null = null;

  function normalize() {
    const write = params as Record<string, unknown>;
    if (params.vaccine_doses === 2) {
      if (stashed) {
        Object.assign(write, stashed);
        stashed = null;
      }
      for (const [first, second] of DOSE_PAIRS) {
        const a = params[first] as number;
        if ((params[second] as number) < a) write[second as string] = a;
      }
      // The delay slider blocks values below ramp-up, but only for drags.
      if (params.vaccine_dose2_delay < params.vaccine_ramp_up) {
        params.vaccine_dose2_delay = params.vaccine_ramp_up;
      }
      return;
    }
    // Guarded: clearing the fields re-triggers the watcher, which would
    // otherwise stash the defaults over the values just saved.
    if (!stashed) {
      stashed = Object.fromEntries(TWO_DOSE_ONLY.map((k) => [k, params[k]]));
    }
    for (const key of TWO_DOSE_ONLY) {
      write[key as string] = structuredClone(DEFAULT_PARAMETERS[key]);
    }
  }

  // Watches the fields too, so a URL or imported JSON that sets them
  // alongside a 1-dose vaccine is normalized as well.
  watch(
    () => [
      params.vaccine_doses,
      params.vaccine_ramp_up,
      ...TWO_DOSE_ONLY.map((k) => params[k]),
      ...DOSE_PAIRS.flat().map((k) => params[k]),
    ],
    normalize,
  );

  hydrate();
  normalize();
  loadWasm().then(() => {
    ready.value = true;
  });

  function exportParams(): Parameters {
    return structuredClone(toRaw(params));
  }

  function importParams(input: unknown) {
    Object.assign(params, mergeImported(input, DEFAULT_PARAMETERS));
  }

  return {
    params,
    ready,
    reset: () => resetUrl(),
    exportParams,
    importParams,
  };
}

export function provideParams(): ParamsStore {
  const store = createParamsStore();
  provide(ParamsKey, store);
  return store;
}

export function useParams(): ParamsStore {
  const store = inject(ParamsKey);
  if (!store) throw new Error("useParams() called without provideParams()");
  return store;
}
