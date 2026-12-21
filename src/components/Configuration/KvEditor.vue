<template>
  <div class="kv">
    <h2>Key-value editor</h2>
    <p>Changes apply to the current page. Add visibleToGroups to set an audience.</p>
    <KvNode v-model="draft" label="Dashboard" :depth="0" />
    <p role="alert">{{ error }}</p>
    <button type="button" @click="reset">Reset</button>
    <button type="button" @click="save" :disabled="saving">Save to Valkey</button>
  </div>
</template>
<script setup>
import { ref, watch } from 'vue';
import { useStore } from 'vuex';
import { stripRootOwnedFields } from '@/utils/config/ConfigHelpers';
import { savePage } from '@/utils/Dashboard';
import KvNode from './KvNode.vue';
const store = useStore();
const draft = ref({});
const error = ref('');
const saving = ref(false);
function reset() {
  const source = store.state.configSource;
  draft.value = JSON.parse(
    JSON.stringify(store.state.currentConfigInfo.confId ? stripRootOwnedFields(source) : source)
  );
  for (const section of draft.value.sections || []) delete section.filteredItems;
  error.value = '';
}
watch(() => store.state.configSource, reset, { immediate: true });
async function save() {
  saving.value = true;
  try {
    const { confId, confPath } = store.state.currentConfigInfo;
    await savePage(confId ? confPath : '', draft.value);
    window.location.reload();
  } catch (e) {
    error.value = e.response?.data?.message || 'Could not save';
  } finally {
    saving.value = false;
  }
}
</script>
<style scoped>
.kv {
  text-align: left;
  color: var(--primary);
  max-height: 65vh;
  overflow: auto;
  padding: 1rem;
}
button {
  font: inherit;
  border-radius: 6px;
  padding: 0.6rem 1rem;
  margin: 0.5rem;
  cursor: pointer;
}
</style>
