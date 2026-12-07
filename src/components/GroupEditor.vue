<script setup lang="ts">
import { computed, ref, toRaw, watch } from "vue";
import { Hint, NumberInput, Toggle } from "cfasim-ui/components";
import { getField } from "../config/uiConfig";
import { useParams } from "../composables/useParams";

const props = defineProps<{
  path: string;
  modelValue: number[];
}>();
const emit = defineEmits<(e: "update:modelValue", v: number[]) => void>();

const { params } = useParams();
const cfg = computed(() => getField(props.path));

function allEqual(values: number[]): boolean {
  return values.every((v) => v === values[0]);
}

// "All Ages" mode: all groups share the first group's value. It starts on
// when the values are equal.
const allMode = ref(allEqual(props.modelValue));

// The array this component last emitted, to tell its own edits from values
// set outside.
let lastEmitted: number[] | null = null;

function emitValues(values: number[]) {
  lastEmitted = values;
  emit("update:modelValue", values);
}

function update(index: number, value: number | undefined) {
  if (value === undefined) return;
  if (allMode.value) {
    emitValues(props.modelValue.map(() => value));
  } else {
    const next = [...props.modelValue];
    next[index] = value;
    emitValues(next);
  }
}

// When "All Ages" is toggled on, snap other values to index 0.
watch(allMode, (on) => {
  if (on && !allEqual(props.modelValue)) {
    emitValues(props.modelValue.map(() => props.modelValue[0]));
  }
});

// Values set from outside (a preset, an import, a reset) decide the mode
// again, as on load. Separate ages that are edited to be equal stay separate.
watch(
  () => props.modelValue,
  (values) => {
    if (toRaw(values) === lastEmitted) return;
    allMode.value = allEqual(values);
  },
);

const numberType = computed<"integer" | "float">(() =>
  cfg.value.type === "integer" ? "integer" : "float",
);
const percent = computed(() => cfg.value.type === "percent");
</script>

<template>
  <div class="group-editor">
    <div class="group-editor__header">
      <span class="group-editor__label">
        {{ cfg.label }}
        <Hint v-if="cfg.tooltip" :text="cfg.tooltip" />
      </span>
      <Toggle v-model="allMode" label="All Ages" />
    </div>
    <NumberInput
      v-if="allMode"
      :label="cfg.label"
      hide-label
      :model-value="modelValue[0]"
      @update:model-value="update(0, $event)"
      :min="cfg.min"
      :max="cfg.max"
      :step="cfg.step"
      :slider="cfg.slider"
      :percent="percent"
      :number-type="numberType"
      live
    />
    <div v-else class="group-editor__grid">
      <div
        v-for="(value, i) in modelValue"
        :key="i"
        class="group-editor__cell"
      >
        <NumberInput
          :label="params.population_fraction_labels[i]"
          :model-value="value"
          @update:model-value="update(i, $event)"
          :min="cfg.min"
          :max="cfg.max"
          :step="cfg.step"
          :slider="cfg.slider"
          :percent="percent"
          :number-type="numberType"
          live
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.group-editor {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.group-editor__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.group-editor__label {
  display: flex;
  align-items: center;
  gap: 0.25em;
  font-size: var(--font-size-sm);
}
.group-editor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 0.5rem;
}
</style>
