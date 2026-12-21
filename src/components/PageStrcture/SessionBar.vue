<template>
  <form class="session-bar" v-if="dashboard.user" method="post" action="/api/logout">
    <span>{{ dashboard.user }}{{ dashboard.editor ? ' · Administrator' : '' }}</span>
    <button type="submit">Sign out</button>
  </form>
</template>
<script setup>
import { dashboard } from '@/utils/Dashboard';
import { onMounted, onUnmounted } from 'vue';
let interval;
let lastActivity = 0;
const activityEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
async function activity(event) {
  if (!event.isTrusted || document.hidden || Date.now() - lastActivity < 60000) return;
  lastActivity = Date.now();
  try {
    const res = await fetch('/api/activity', { method: 'POST', cache: 'no-store' });
    if ([401, 403].includes(res.status)) await check();
  } catch {
    // The next interaction can retry when the network returns.
  }
}
async function check() {
  try {
    const res = await fetch('/api/session', { cache: 'no-store' });
    if ([401, 403].includes(res.status)) window.location.replace('/');
    else if (res.ok && dashboard.audience && (await res.json()).audience !== dashboard.audience)
      window.location.reload();
  } catch {
    /* Retry when connectivity returns. */
  }
}
onMounted(() => {
  activityEvents.forEach((name) => window.addEventListener(name, activity, { passive: true }));
  interval = setInterval(check, 60000);
  window.addEventListener('focus', check);
});
onUnmounted(() => {
  activityEvents.forEach((name) => window.removeEventListener(name, activity));
  clearInterval(interval);
  window.removeEventListener('focus', check);
});
</script>
<style scoped>
.session-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 1rem;
  padding: 0.45rem 1.2rem;
  font-size: 0.9rem;
  color: var(--primary);
  background: var(--background);
}
button {
  color: inherit;
  border: 1px solid currentColor;
  border-radius: 5px;
  background: transparent;
  padding: 0.3rem 0.7rem;
  cursor: pointer;
}
</style>
