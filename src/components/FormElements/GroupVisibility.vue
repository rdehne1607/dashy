<template>
  <fieldset v-if="dashboard.editor" class="group-picker">
    <legend>Visible to groups</legend>
    <p>
      {{
        chosen.length
          ? 'Members of any selected group, within the parent’s audience.'
          : 'Everyone with access to the parent.'
      }}
    </p>
    <input
      type="search"
      v-model="query"
      placeholder="Find a Keycloak group"
      aria-label="Find a Keycloak group"
    />
    <div class="choices">
      <label v-for="group in groups" :key="group.id">
        <input type="checkbox" v-model="chosen" :value="group.id" /> {{ group.displayName }}
      </label>
    </div>
  </fieldset>
</template>
<script setup>
import { ref, computed } from 'vue';
import { dashboard } from '@/utils/Dashboard';
const chosen = defineModel({ type: Array, default: () => [] });
const query = ref('');
const groups = computed(() => {
  const missing = chosen.value
    .filter((id) => !dashboard.groups.some((g) => g.id === id))
    .map((id) => ({ id, displayName: 'Removed group · ' + id.slice(0, 8) }));
  return [...missing, ...dashboard.groups]
    .filter((g) => g.displayName.toLowerCase().includes(query.value.toLowerCase()))
    .sort((a, b) => Number(chosen.value.includes(b.id)) - Number(chosen.value.includes(a.id)));
});
</script>
<style scoped>
.group-picker {
  color: var(--primary);
  border: 1px solid currentColor;
  border-radius: 8px;
  margin: 1rem 0;
  padding: 0.8rem;
  text-align: left;
}
legend {
  font-weight: bold;
}
p {
  margin: 0 0 0.65rem;
  font-size: 0.9rem;
}
.choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  max-height: 9rem;
  overflow: auto;
  gap: 0.45rem;
  margin-top: 0.65rem;
}
input[type='search'] {
  font: inherit;
  padding: 0.45rem;
  border-radius: 4px;
  width: 100%;
}
input[type='checkbox'] {
  accent-color: var(--primary);
}
label {
  cursor: pointer;
  overflow-wrap: anywhere;
}
</style>
