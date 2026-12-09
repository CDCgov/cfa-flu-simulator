<script setup lang="ts">
import { computed } from "vue";
import MitigationSection from "../components/MitigationSection.vue";
import PresetGroup from "../components/PresetGroup.vue";
import ParamField from "../components/ParamField.vue";
import MatrixInput from "../components/MatrixInput.vue";
import { useParams } from "../composables/useParams";
import { COMMUNITY_PRESETS, COMMUNITY_FIELDS } from "../config/presets";

const { params } = useParams();
const durationMax = computed(() =>
  Math.max(1, params.days - params.community_start),
);
</script>

<template>
  <MitigationSection
    label="Changes in social contact"
    :enabled="params.community_enabled"
    @update:enabled="params.community_enabled = $event"
  >
    <ParamField
      path="community_start"
      v-model="params.community_start"
      :max="params.days"
    />
    <ParamField
      path="community_duration"
      v-model="params.community_duration"
      :max="durationMax"
    />
    <PresetGroup
      :presets="COMMUNITY_PRESETS"
      :fields="COMMUNITY_FIELDS"
      hint="Choose a preset or customize the contact reduction matrix"
      :start-open="false"
    >
      <MatrixInput
        path="community_effectiveness"
        v-model="params.community_effectiveness"
      />
    </PresetGroup>
  </MitigationSection>
</template>
