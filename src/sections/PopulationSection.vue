<script setup lang="ts">
import { useParams } from "../composables/useParams";
import { POPULATION_PRESETS, POPULATION_FIELDS } from "../config/presets";
import ParamField from "../components/ParamField.vue";
import PresetGroup from "../components/PresetGroup.vue";

const { params } = useParams();
</script>

<template>
  <PresetGroup :presets="POPULATION_PRESETS"
    :fields="POPULATION_FIELDS"
    hint="Sets the population size. Enter a different size under Advanced settings to use a custom population.">
    <ParamField path="population" v-model="params.population" />
    <ParamField path="fraction_initial_immune" v-model="params.fraction_initial_immune" />
    <ParamField path="initial_infections_per_million" v-model="params.initial_infections_per_million" />
  </PresetGroup>
</template>
