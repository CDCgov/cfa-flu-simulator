<script setup lang="ts">
import { defineAsyncComponent, ref } from "vue";
import { Button, Expander, Hint, SidebarLayout } from "cfasim-ui/components";
import { provideParams } from "./composables/useParams";
import { useHashRoute } from "./composables/useHashRoute";
import FileMenu from "./components/FileMenu.vue";
import ParamField from "./components/ParamField.vue";
import PopulationSection from "./sections/PopulationSection.vue";
import ViralSection from "./sections/ViralSection.vue";
import VaccineSection from "./sections/VaccineSection.vue";
import AntiviralsSection from "./sections/AntiviralsSection.vue";
import CommunitySection from "./sections/CommunitySection.vue";
import DownloadReportButton from "./components/DownloadReportButton.vue";
import ResultsView, { type ResultsTab } from "./views/ResultsView.vue";

// Lazy: the rendered docs are a sizeable chunk only the docs tab needs.
const ModelDocsView = defineAsyncComponent(
  () => import("./views/ModelDocsView.vue"),
);

const { params, ready, reset } = provideParams();
const importError = ref<string | null>(null);

function handleReset() {
  importError.value = null;
  reset();
}

const tabs: { value: ResultsTab; label: string }[] = [
  { value: "charts", label: "Incidence charts" },
  { value: "summary", label: "Summary tables" },
  { value: "model", label: "Model description" },
];
const { tab, section, selectTab, selectSection } = useHashRoute();
const aboutOpen = ref(false);
const sidebarFooter = ref<HTMLElement | null>(null);

// The footer ends the scroll pane, so the opened section would otherwise
// grow below the fold. Runs when the expander's open animation finishes.
function revealAbout() {
  if (aboutOpen.value) sidebarFooter.value?.scrollIntoView({ block: "nearest" });
}

const gitCommit = __GIT_COMMIT__;
const gitTag = __GIT_TAG__;
const sourceUrl = __SOURCE_URL__;
const contactEmail = __CONTACT_EMAIL__;
const behindTheModelUrl = __BEHIND_THE_MODEL_URL__;

function handleTabChange(value: string | undefined) {
  const match = tabs.find((candidate) => candidate.value === value);
  if (match) selectTab(match.value);
}
</script>

<template>
  <SidebarLayout :tab="tab" :tabs="tabs" :max-width="1600" @update:tab="handleTabChange">
    <template #sidebar-header-start>
      <FileMenu v-if="ready" @error="importError = $event" />
    </template>
    <template #sidebar>
      <p class="sidebar-intro" data-review="sidebar-intro">
        This simulator is designed to support preparedness by exploring how vaccination,
        antiviral treatment, and changes in social contact may affect the magnitude and timing of an influenza pandemic.
        It is most applicable for simulating large populations, in the tens of thousands or more. Results are
        illustrative scenario comparisons and are not exact forecasts for any community.

        Hover over the
        <Hint text="" /> icons for more information about each parameter.
        <template v-if="behindTheModelUrl">
          Read our
          <a :href="behindTheModelUrl">Behind the Model</a> to learn more
          about the modeling methods.
        </template>
      </p>
      <template v-if="ready">
        <Button class="sidebar-reset" variant="neutral" @click="handleReset">Reset</Button>
        <p v-if="importError" class="import-error" role="alert">
          {{ importError }}
        </p>
        <ParamField path="days" v-model="params.days" />
        <section class="sidebar-group" aria-labelledby="population-heading">
          <h2 id="population-heading">Population</h2>
          <PopulationSection />
        </section>
        <section class="sidebar-group" aria-labelledby="viral-heading">
          <h2 id="viral-heading">Transmission and severity</h2>
          <ViralSection />
        </section>
        <section class="sidebar-group">
          <h2>Interventions</h2>
          <VaccineSection />
          <AntiviralsSection />
          <CommunitySection />
        </section>
      </template>
      <p v-else class="loading">Loading model…</p>
      <footer ref="sidebarFooter" class="sidebar-footer" @animationend="revealAbout">
        <Expander v-model:open="aboutOpen" label="About this app">
          <p v-if="sourceUrl" class="about-line">
            <a :href="sourceUrl" target="_blank" rel="noopener noreferrer">Source code</a>
          </p>
          <p v-if="gitTag" class="about-line">Version: {{ gitTag }}</p>
          <p v-if="gitCommit" class="about-line">Commit: {{ gitCommit }}</p>
          <p v-if="contactEmail" class="about-line">
            Questions? Contact us:
            <a :href="`mailto:${contactEmail}`">{{ contactEmail }}</a>
          </p>
        </Expander>
        <p class="about-line">
          <a href="https://www.cdc.gov/other/privacy.html" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
        </p>
      </footer>
    </template>
    <template #topbar-end>
      <DownloadReportButton v-if="ready" />
    </template>
    <header v-if="tab === 'charts'" class="main-intro" data-review="main-intro">
      <h1>CDC Pandemic Influenza Simulator</h1>
      <p>
        This interactive tool is designed to help public health decision-makers explore the potential impacts of
        vaccination, antiviral treatment, and changes in social contact during a potential influenza pandemic. Results
        are illustrative scenario comparisons and are not forecasts for any specific community.
      </p>
    </header>
    <template v-if="ready">
      <!-- Results stay mounted under the docs tab (clipped, not removed):
           the PDF report reads its header and tables from the DOM. -->
      <div class="results-host" :inert="tab === 'model'">
        <ResultsView :tab="tab" />
      </div>
      <ModelDocsView v-if="tab === 'model'" :section="section" @navigate="selectSection" />
    </template>
  </SidebarLayout>
</template>

<style>
:root {
  --accent: rgb(0, 87, 183);
  --font-family:
    "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
    Helvetica, Arial, sans-serif;
  /* Input and button colour from cfasim-ui's cdc theme (themes/cdc.css),
     without adopting the rest of that theme. */
  --color-primary: light-dark(#007a99, #33b5d6);
  --color-primary-hover: light-dark(#006680, #4dc4e0);
  --color-primary-active: light-dark(#005c73, #1fa8cc);
}

/* Sidebar background and edge from the cdc theme. SidebarLayout paints
   --color-bg-1 on its scroll pane and collapsed rail with scoped rules, so
   the custom property is overridden on the rail (which both inherit) rather
   than out-specifying those rules. */
.SidebarLayout .SidebarRail {
  --color-bg-1: light-dark(#f4fbfc, #162a2e);
}

.SidebarLayout .SidebarRail .SidebarScroll {
  border-right-color: light-dark(#c5e4ec, #264349);
}

/* The library renders expander labels as tracked-out caps. Three classes
   outrank its scoped rule for every expander in the sidebar. */
.SidebarLayout .SidebarRail .expander-trigger {
  text-transform: none;
  letter-spacing: normal;
}
</style>

<style scoped>
.results-host[inert] {
  height: 0;
  overflow: hidden;
}

.loading {
  padding: 1rem;
  opacity: 0.7;
}

/* The pane's flex gap already separates the intro from its neighbours. */
.sidebar-intro {
  margin: 0;
}

.sidebar-reset {
  align-self: flex-start;
}

/* Heading plus its content share one column so the spacing inside a group
   (12px) is tighter than the spacing between groups (24px). */
.sidebar-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
}

.sidebar-group+.sidebar-group {
  margin-top: var(--space-3);
}

.sidebar-group:last-of-type {
  padding-bottom: var(--space-3);
}

/* .Sidebar prefix outranks the library's own h2 margin rule. */
.Sidebar .SidebarScroll h2 {
  margin: 0;
}

.import-error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--font-size-xs);
}

.sidebar-footer {
  margin-top: auto;
  padding-top: var(--space-4);
  border-top: 1px solid var(--color-border);
  font-size: var(--font-size-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.about-line {
  margin: 0;
}
</style>
