<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import AuthPageCard from "@/modules/auth/components/AuthPageCard.vue";
import LoginForm from "@/modules/auth/components/LoginForm.vue";
import { useAuth } from "@/modules/auth/composables/useAuth";
import type { LoginPayload } from "@/modules/auth/types/auth.types";
import { toErrorMessage } from "@/shared/api/error-handler";
import { ApiError } from "@/shared/api/error-handler";

const router = useRouter();
const route = useRoute();
const { login } = useAuth();
const loading = ref(false);
const error = ref("");
const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  "10001": "帳號錯誤",
  "10002": "密碼錯誤",
  "10029": "此帳號因未在期限內完成在學驗證，已停權。如有疑問請聯絡管理員。",
  "10035": "此帳號已被停權。如有疑問請聯絡管理員。",
  "10007": "電子郵件格式錯誤",
  "10038": "此帳號已超過使用期限，已停權。請聯絡管理員解除停權並延長期限。",
  "10040": "政大信箱請使用「政大師生」登入"
};

const handleSubmit = async (payload: LoginPayload): Promise<void> => {
  loading.value = true;
  error.value = "";

  try {
    await login(payload);
    const requestedRedirect = typeof route.query.redirect === "string" ? route.query.redirect : "/workspace/projects";
    const redirect = requestedRedirect.startsWith("/") && !requestedRedirect.startsWith("//")
      ? requestedRedirect
      : "/";
    await router.push(redirect);
  } catch (err) {
    if (err instanceof ApiError && err.statusCode && LOGIN_ERROR_MESSAGES[err.statusCode]) {
      error.value = LOGIN_ERROR_MESSAGES[err.statusCode];
    } else {
      error.value = toErrorMessage(err);
    }
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <AuthPageCard class="login-page">
    <template #intro>
      <div class="login-intro">
        <h2>社會投資報酬率<br />評估系統</h2>
        <p>盤點計畫的投入、成果與社會價值。</p>
      </div>
    </template>
    <LoginForm :loading="loading" :error="error" @submit="handleSubmit" />
  </AuthPageCard>
</template>

<style scoped>
.login-intro h2 { margin: 0; font-size: clamp(30px, 4.2vw, 52px); line-height: 1.2; letter-spacing: -.04em; }
.login-intro p { margin: 14px 0 0; color: var(--ui-on-dark-muted); font-size: 16px; line-height: 1.65; }

@media (max-width: 780px) {
  .login-intro h2 { font-size: 28px; }
  .login-intro p { margin-top: 8px; }
}
</style>
