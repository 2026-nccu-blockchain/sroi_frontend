<script setup lang="ts">
import { useRouter } from "vue-router";

const router = useRouter();

// 直接開網址進來時沒有上一頁，就回首頁
const goBack = (): void => {
  if (window.history.state?.back) {
    router.back();
  } else {
    router.push({ name: "home" });
  }
};
</script>

<template>
  <section class="not-found">
    <p class="not-found__code">404</p>
    <h1>找不到這個頁面</h1>
    <p class="not-found__message">網址可能輸入錯誤，或頁面已被移除。</p>
    <div class="not-found__actions">
      <RouterLink class="not-found__button not-found__button--primary" :to="{ name: 'home' }">回首頁</RouterLink>
      <button class="not-found__button" type="button" @click="goBack">回上一頁</button>
    </div>
  </section>
</template>

<style scoped>
.not-found {
  display: grid;
  justify-items: center;
  gap: 12px;
  width: min(100%, 400px);
  text-align: center;
}

.not-found__code {
  margin: 0;
  font-size: 72px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.04em;
}

h1 {
  margin: 0;
}

.not-found__message {
  margin: 0;
  color: var(--ui-text-muted);
}

.not-found__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 12px;
}

.not-found__button {
  padding: 10px 18px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-panel);
  color: var(--ui-text);
  font-size: 14px;
  text-decoration: none;
}

.not-found__button:hover {
  background: var(--ui-subtle);
}

.not-found__button--primary {
  background: var(--ui-action);
  color: #fff;
}

.not-found__button--primary:hover {
  background: #333;
}
</style>
