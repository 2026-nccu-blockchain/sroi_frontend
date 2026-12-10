<template>
  <div class="form-layout">
    <RouterView />
  </div>
</template>

<style scoped>
.form-layout {
  min-height: 100vh;
  background: var(--ui-canvas);
}

.form-layout :deep(.form-topbar) {
  min-height: 64px;
  border-bottom: 1px solid var(--ui-action-hover);
  background: var(--ui-action);
  color: #fff;
}

.form-layout :deep(.form-tabs) {
  display: flex;
  justify-content: center;
  gap: 16px;
  border-bottom: 1px solid var(--ui-border);
  background: var(--ui-panel);
}

.form-layout :deep(.form-tabs__item) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 76px;
  min-height: 44px;
  padding: 2px 12px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: var(--ui-radius) var(--ui-radius) 0 0;
  background: transparent;
  color: var(--ui-text-muted);
  font-size: 16px;
  font-weight: 650;
  text-decoration: none;
}

.form-layout :deep(.form-tabs__item[aria-current="page"]) {
  border-bottom-color: var(--ui-emphasis);
  background: var(--ui-accent-soft);
  color: var(--ui-accent);
  font-weight: 750;
}

.form-layout :deep(.form-tabs__item:is(button, a):hover) { background: var(--ui-subtle); }
.form-layout :deep(.form-tabs__item:focus-visible) { outline: 2px solid var(--ui-accent); outline-offset: -3px; }

@media (max-width: 720px) {
  .form-layout :deep(.form-topbar) { min-height: 56px; }
}
</style>
