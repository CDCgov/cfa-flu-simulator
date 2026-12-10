<script setup lang="ts">
import { useParams } from "../composables/useParams";
import { POPULATION_PRESETS } from "../config/presets";
import ParamField from "../components/ParamField.vue";
import PresetGroup from "../components/PresetGroup.vue";

const { params } = useParams();
</script>

<template>
  <PresetGroup :presets="POPULATION_PRESETS"
    hint="Sets the population size. The vaccine doses available and administration rate scale with it unless you have changed them. Enter a different size under Advanced settings to use a custom population.">
    <ParamField path="population" v-model="params.population" />
    <ParamField path="fraction_initial_immune" v-model="params.fraction_initial_immune" />
    <ParamField path="initial_infections_per_million" v-model="params.initial_infections_per_million" />
  </PresetGroup>
</template>
