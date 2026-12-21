<template>
  <div class="kv-node">
    <div class="kv-line">
      <strong>{{ label }}</strong>
      <button v-if="removable" type="button" @click="$emit('remove')">Remove</button>
    </div>
    <GroupVisibility v-if="label === 'visibleToGroups'" v-model="model" />
    <template v-else-if="model !== null && typeof model === 'object'">
      <details :open="depth === 0">
        <summary>{{ Array.isArray(model) ? 'List' : 'Object' }} · {{ Object.keys(model).length }}</summary>
        <KvNode
          v-for="key in Object.keys(model)"
          :key="key"
          :label="key"
          :depth="depth + 1"
          removable
          v-model="model[key]"
          @remove="remove(key)"
        />
        <form @submit.prevent="add" class="kv-line">
          <input v-if="!Array.isArray(model)" v-model.trim="field" placeholder="New key" required />
          <select v-model="kind">
            <option v-for="type in types" :key="type">{{ type }}</option>
          </select>
          <button type="submit">Add</button>
        </form>
      </details>
    </template>
    <input v-else-if="typeof model === 'boolean'" type="checkbox" v-model="model" />
    <input v-else-if="typeof model === 'number'" type="number" v-model.number="model" />
    <textarea v-else v-model="model" rows="1" :aria-label="label"></textarea>
  </div>
</template>
<script setup>
import { ref } from 'vue';
import GroupVisibility from '@/components/FormElements/GroupVisibility.vue';
const model = defineModel();
defineProps({ label: String, depth: Number, removable: Boolean });
defineEmits(['remove']);
const field = ref('');
const kind = ref('Text');
const types = ['Text', 'Number', 'Boolean', 'List', 'Object'];
function add() {
  const value = ['', 0, false, [], {}][types.indexOf(kind.value)];
  if (Array.isArray(model.value)) model.value.push(value);
  else if (field.value && !(field.value in model.value) && field.value !== 'prototype') {
    model.value[field.value] = field.value === 'visibleToGroups' ? [] : value;
    field.value = '';
  }
}
function remove(key) {
  if (Array.isArray(model.value)) model.value.splice(Number(key), 1);
  else delete model.value[key];
}
</script>
<style scoped>
.kv-node {
  border-left: 2px solid var(--primary);
  margin: 0.45rem 0 0.45rem 0.4rem;
  padding-left: 0.8rem;
}
.kv-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}
summary,
button {
  cursor: pointer;
}
textarea {
  width: 95%;
}
button,
textarea,
input,
select {
  font: inherit;
  padding: 0.35rem;
  border-radius: 0.3rem;
}
</style>
