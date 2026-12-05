<script setup lang="ts">
import { computed } from "vue";
import { Hint, NumberInput, Toggle } from "cfasim-ui/components";
import { getField } from "../config/uiConfig";
import { expandAgeValue, useParams, type AgeValue } from "../composables/useParams";

const props = defineProps<{
  path: string;
  modelValue: AgeValue;
}>();
const emit = defineEmits<(e: "update:modelValue", v: AgeValue) => void>();

const { params } = useParams();
const cfg = computed(() => getField(props.path));

function setAllMode(on: boolean | undefined) {
  const value = props.modelValue;
  if (on === true && Array.isArray(value)) {
    emit("update:modelValue", value[0]);
  } else if (on === false && typeof value === "number") {
    emit("update:modelValue", expandAgeValue(value, params.n));
  }
}

function update(index: number, value: number | undefined) {
  if (value === undefined) return;
  if (Array.isArray(props.modelValue)) {
    const next = [...props.modelValue];
    next[index] = value;
    emit("update:modelValue", next);
  } else {
    emit("update:modelValue", value);
  }
}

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
      <Toggle
        :model-value="typeof modelValue === 'number'"
        @update:model-value="setAllMode"
        label="All Ages"
      />
    </div>
    <NumberInput
      v-if="typeof modelValue === 'number'"
      :label="cfg.label"
      hide-label
      :model-value="modelValue"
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
