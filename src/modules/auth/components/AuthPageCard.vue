<template>
  <main class="auth-card">
    <div class="auth-card__intro">
      <div class="auth-card__brand">
        <img class="brand-logo" src="/nccu-logo.png" width="28" height="28" alt="" />
        政大 SROI
      </div>
      <slot name="intro" />
    </div>
    <div class="auth-card__panel">
      <slot />
    </div>
  </main>
</template>

<style scoped>
.auth-card { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); width: min(100%, 1040px); overflow: hidden; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); }
.auth-card__intro { display: grid; align-content: space-between; gap: 44px; min-height: 460px; padding: clamp(24px, 5vw, 60px); border-bottom: 4px solid var(--ui-emphasis); background: var(--ui-action); color: #fff; }
.auth-card__brand { display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 800; letter-spacing: .06em; }
.auth-card__panel { display: grid; align-items: center; justify-items: center; min-width: 0; padding: clamp(20px, 4.5vw, 52px); }

.auth-card__panel :deep(.auth-form) { display: grid; gap: 16px; width: min(100%, 400px); }
.auth-card__panel :deep(.auth-form__title) { margin: 0 0 4px; }
.auth-card__panel :deep(.auth-form__field) { display: grid; gap: 6px; color: var(--ui-text); font-size: 15px; font-weight: 700; }
.auth-card__panel :deep(.auth-form__field input), .auth-card__panel :deep(.auth-form__input-row) { min-height: 44px; width: 100%; min-width: 0; border: 1px solid var(--ui-border); border-radius: var(--ui-radius); background: var(--ui-panel); color: var(--ui-text); }
.auth-card__panel :deep(.auth-form__field input) { padding: 9px 12px; font: inherit; font-size: 16px; font-weight: 400; }
.auth-card__panel :deep(.auth-form__input-row) { display: flex; align-items: center; }
.auth-card__panel :deep(.auth-form__input-row:focus-within) { outline: 2px solid var(--ui-accent); outline-offset: 1px; }
.auth-card__panel :deep(.auth-form__input-row input) { flex: 1; min-height: 42px; border: 0; background: transparent; outline: 0; }
.auth-card__panel :deep(.auth-form__toggle) { flex: none; min-height: 42px; border: 0; padding: 0 12px; background: transparent; color: var(--ui-accent); font-size: 14px; font-weight: 700; }
.auth-card__panel :deep(.auth-form__toggle:hover) { background: var(--ui-accent-soft); }
.auth-card__panel :deep(.auth-form__submit) { min-height: 44px; padding: 9px 16px; border: 1px solid var(--ui-action); border-radius: var(--ui-radius); background: var(--ui-action); color: #fff; font-size: 16px; font-weight: 700; }
.auth-card__panel :deep(.auth-form__submit:hover:not(:disabled)) { background: var(--ui-action-hover); }
.auth-card__panel :deep(.auth-form__submit:disabled) { cursor: not-allowed; opacity: .55; }
.auth-card__panel :deep(.auth-form__error) { margin: 0; padding: 12px 14px; border: 1px solid var(--ui-danger-border); border-radius: var(--ui-radius); background: var(--ui-danger-soft); color: var(--ui-danger); font-size: 14px; line-height: 1.6; }
.auth-card__panel :deep(.auth-form__note) { margin: 0; color: var(--ui-text-muted); font-size: 14px; font-weight: 400; line-height: 1.6; }
.auth-card__panel :deep(.auth-form__back) { justify-self: center; color: var(--ui-accent); font-size: 14px; text-underline-offset: 4px; }

@media (max-width: 780px) {
  .auth-card { grid-template-columns: minmax(0, 1fr); max-width: 510px; }
  .auth-card__intro { min-height: 0; gap: 20px; padding: 24px 20px; }
}
</style>
