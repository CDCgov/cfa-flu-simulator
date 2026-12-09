<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Expander, SelectBox } from "cfasim-ui/components";
import { useParams } from "../composables/useParams";
import { applyPreset, findMatchingPreset, type Preset } from "../config/presets";

// A preset dropdown over the fields it controls, which go in the default
// slot and render under a collapsible "Advanced settings" header.
const props = defineProps<{
  presets: Preset[];
  fields: string[];
  hint: string;
  startOpen?: boolean;
}>();

const { params } = useParams();

const options = computed(() =>
  props.presets.map((preset) => ({ value: preset.id, label: preset.label })),
);

// Track the last applied preset so we can detect user edits in conditional fields.
// For population presets, if vaccines haven't been edited since the last preset,
// they'll be updated when switching to a new preset.
const lastAppliedPreset = ref<Preset | undefined>();

// Derived from the parameters, not stored: a shared link or an import that
// matches a preset shows it, and editing any of its fields falls back to the
// "Custom" placeholder.
const matching = computed(() => findMatchingPreset(props.presets, params, props.fields));
const selected = computed({
  get: () => matching.value?.id ?? "",
  set: (id: string | undefined) => {
    const preset = props.presets.find((candidate) => candidate.id === id);
    if (preset) {
      const presetValues = applyPreset(preset, params, lastAppliedPreset.value);
      Object.assign(params, structuredClone(presetValues));
      lastAppliedPreset.value = preset;
    }
  },
});

// Advanced settings start closed by default, or open if startOpen=true.
// If Custom state is detected (no matching preset), optionally reopen.
const advancedOpen = ref(props.startOpen ?? !matching.value);
watch(matching, (preset) => {
  if (!preset && (props.startOpen ?? true)) advancedOpen.value = true;
});
</script>

<template>
  <div class="preset-group">
    <SelectBox
      v-model="selected"
      label="Preset"
      :hint="hint"
      placeholder="Custom"
      :options="options"
    />
    <Expander v-model:open="advancedOpen" label="Advanced settings">
      <slot />
    </Expander>
  </div>
</template>

<style scoped>
.preset-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
</style>

