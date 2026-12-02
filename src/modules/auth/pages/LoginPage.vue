<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";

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
  <LoginForm :loading="loading" :error="error" @submit="handleSubmit" />
</template>
