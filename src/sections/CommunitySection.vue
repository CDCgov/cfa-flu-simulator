<script setup lang="ts">
import MitigationSection from "../components/MitigationSection.vue";
import PresetGroup from "../components/PresetGroup.vue";
import ParamField from "../components/ParamField.vue";
import MatrixInput from "../components/MatrixInput.vue";
import { useParams } from "../composables/useParams";
import { COMMUNITY_PRESETS } from "../config/presets";
import UI_TEXT from "../config/ui-text.json";

const { params } = useParams();
</script>

<template>
  <MitigationSection
    label="Changes in social contact"
    :enabled="params.community_enabled"
    @update:enabled="params.community_enabled = $event"
  >
    <ParamField path="community_start" v-model="params.community_start" />
    <ParamField path="community_duration" v-model="params.community_duration" />
    <PresetGroup
      :presets="COMMUNITY_PRESETS"
      :hint="UI_TEXT.sidebar.groups.interventions.contact_preset_hint"
      :start-open="false"
    >
      <MatrixInput
        path="community_effectiveness"
        v-model="params.community_effectiveness"
      />
    </PresetGroup>
  </MitigationSection>
</template>
