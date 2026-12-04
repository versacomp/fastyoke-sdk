<script setup lang="ts">
/**
 * <WorkflowSection /> — entity-scoped FSM jobs panel.
 *
 * Composes the internal useEntityJobs + useEntityEventLog composables
 * (Task 4) into a single panel for a generated detail page. Renders
 * each job's schema name + current state badge, plus the chronological
 * event log merged across every job.
 *
 * The `entityType` prop is currently accepted for API symmetry with the
 * React <WorkflowSection> equivalent — sdk-core's JobsClient.list
 * filters only by entityId today, and the schema doesn't carry entity
 * type either, so client-side scoping isn't needed for v0.1.
 */
import { computed } from 'vue';
import { useEntityJobs } from '../composables/useEntityJobs';
import { useEntityEventLog } from '../composables/useEntityEventLog';

const props = defineProps<{
  entityType: string;
  entityId: string;
}>();

const { jobs, isLoading: jobsLoading, error: jobsError } = useEntityJobs(
  props.entityId,
);

const jobIds = computed<string[]>(() => jobs.value.map((j) => j.id));

const { events, isLoading: eventsLoading, error: eventsError } = useEntityEventLog(
  jobIds,
);

const isLoading = computed(() => jobsLoading.value || eventsLoading.value);
const error = computed(() => jobsError.value ?? eventsError.value);
</script>

<template>
  <section :class="['fy-workflow-section', $attrs.class as string]">
    <h3 class="fy-workflow-section__title">Workflow</h3>

    <p v-if="isLoading" class="fy-workflow-section__loading">Loading workflow…</p>
    <p v-else-if="error" class="fy-workflow-section__error">{{ error.message }}</p>

    <template v-else>
      <div v-if="jobs.length === 0" class="fy-workflow-section__empty">
        No workflow jobs yet.
      </div>

      <ul v-else class="fy-workflow-section__jobs">
        <li v-for="job in jobs" :key="job.id" class="fy-workflow-section__job">
          <span class="fy-workflow-section__job-schema">{{ job.schema_name ?? 'unknown schema' }}</span>
          <span class="fy-workflow-section__job-state" data-current="true">
            {{ job.current_state }}
          </span>
        </li>
      </ul>

      <ol v-if="events.length" class="fy-workflow-section__events">
        <li v-for="entry in events" :key="entry.id" class="fy-workflow-section__event">
          <time :datetime="entry.timestamp">{{ entry.timestamp }}</time>
          <strong>{{ entry.event_type }}</strong>
        </li>
      </ol>
    </template>
  </section>
</template>

<style scoped>
.fy-workflow-section { border: 1px solid var(--fy-border, #e5e7eb); border-radius: 0.5rem; padding: 1rem; }
.fy-workflow-section__title { margin: 0 0 0.75rem; font-size: 0.9375rem; font-weight: 600; }

.fy-workflow-section__loading { color: var(--fy-fg-muted, #6b7280); margin: 0; }
.fy-workflow-section__error   { color: var(--fy-error, #b91c1c); margin: 0; }
.fy-workflow-section__empty   { color: var(--fy-fg-muted, #6b7280); }

.fy-workflow-section__jobs { list-style: none; padding: 0; margin: 0 0 0.75rem; display: flex; flex-direction: column; gap: 0.375rem; }
.fy-workflow-section__job { display: flex; gap: 0.5rem; align-items: center; }
.fy-workflow-section__job-schema { font-weight: 500; }
.fy-workflow-section__job-state[data-current='true'] {
  font-size: 0.75rem; padding: 0.125rem 0.5rem;
  border-radius: 999px; background: var(--fy-accent, #2563eb); color: #fff;
}

.fy-workflow-section__events { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.8125rem; }
.fy-workflow-section__event { display: flex; gap: 0.5rem; align-items: baseline; }
</style>
