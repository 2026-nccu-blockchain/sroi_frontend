<script setup lang="ts">
import { reactive, ref } from "vue";

import type { LoginKind, LoginPayload } from "@/modules/auth/types/auth.types";
import { EMAIL_DOMAIN, normalizeEmailPrefix, normalizeExternalEmail } from "@/modules/auth/utils/email";

const KINDS: { key: LoginKind; label: string }[] = [
  { key: "nccu", label: "政大師生" },
  { key: "external", label: "非政大師生" }
];

const emit = defineEmits<{
  submit: [payload: LoginPayload];
}>();

const props = defineProps<{
  loading?: boolean;
  error?: string;
}>();

// 政大師生只輸入 @ 前面的帳號；非政大師生（校外人士）輸入完整 email，沒有註冊（由管理員邀請）
const kind = ref<LoginKind>("nccu");
const form = reactive({
  emailPrefix: "",
  email: "",
  password: ""
});

const switchKind = (value: LoginKind): void => {
  kind.value = value;
  formatError.value = "";
};

const showPassword = ref(false);
const formatError = ref("");

const onSubmit = (): void => {
  if (kind.value === "external") {
    const email = normalizeExternalEmail(form.email);
    if (!email) {
      formatError.value = form.email.trim().toLowerCase().endsWith(EMAIL_DOMAIN)
        ? "政大信箱請使用「政大師生」登入"
        : "請輸入完整的電子郵件，例如 name@example.com";
      return;
    }
    formatError.value = "";
    emit("submit", { email, password: form.password });
    return;
  }
  const emailPrefix = normalizeEmailPrefix(form.emailPrefix);
  if (!emailPrefix) {
    formatError.value = "請輸入 iNCCU 信箱（@ 前面的部分），只能包含英數字與 . _ % + -";
    return;
  }
  formatError.value = "";
  emit("submit", { email_prefix: emailPrefix, password: form.password });
};
</script>

<template>
  <form class="login-form auth-form" @submit.prevent="onSubmit">
    <h1 class="auth-form__title">登入</h1>

    <div class="login-form__kinds" role="tablist" aria-label="登入身分">
      <button
        v-for="item in KINDS"
        :key="item.key"
        type="button"
        role="tab"
        class="login-form__kind"
        :class="{ 'login-form__kind--active': kind === item.key }"
        :aria-selected="kind === item.key"
        @click="switchKind(item.key)"
      >
        {{ item.label }}
      </button>
    </div>

    <label v-if="kind === 'nccu'" class="auth-form__field">
      iNCCU 信箱
      <div class="auth-form__input-row">
        <input
          v-model="form.emailPrefix"
          type="text"
          placeholder="輸入 iNCCU 的信箱"
          autocomplete="username"
          autocapitalize="off"
          spellcheck="false"
          required
          @input="formatError = ''"
        />
        <span class="login-form__domain">{{ EMAIL_DOMAIN }}</span>
      </div>
    </label>
    <label v-else class="auth-form__field">
      電子郵件
      <input
        v-model="form.email"
        type="email"
        placeholder="完整的電子郵件，例如 name@example.com"
        autocomplete="username"
        autocapitalize="off"
        spellcheck="false"
        required
        @input="formatError = ''"
      />
    </label>

    <div class="auth-form__field">
      <label for="login-password">密碼</label>
      <div class="auth-form__input-row">
        <input
          id="login-password"
          v-model="form.password"
          :type="showPassword ? 'text' : 'password'"
          placeholder="輸入密碼"
          autocomplete="current-password"
          required
        />
        <button
          type="button"
          class="auth-form__toggle"
          :aria-label="showPassword ? '隱藏密碼' : '顯示密碼'"
          @click="showPassword = !showPassword"
        >
          {{ showPassword ? "隱藏" : "顯示" }}
        </button>
      </div>
    </div>

    <RouterLink
      class="login-form__forgot"
      :to="{ name: 'forgot-password', query: kind === 'external' ? { type: 'external' } : {} }"
    >忘記密碼？</RouterLink>

    <p v-if="formatError || props.error" class="auth-form__error" role="alert">{{ formatError || props.error }}</p>

    <button class="auth-form__submit" type="submit" :disabled="loading">
      {{ loading ? "登入中..." : "登入" }}
    </button>

    <!-- 校外人士由管理員邀請，沒有自行註冊 -->
    <RouterLink v-if="kind === 'nccu'" class="auth-form__back" :to="{ name: 'register' }">還沒有帳號？前往註冊</RouterLink>
    <p v-else class="auth-form__note login-form__hint">非政大師生的帳號由管理員邀請建立，請留意邀請信。</p>
  </form>
</template>

<style scoped>
.login-form__kinds {
  display: flex;
  gap: 24px;
  box-shadow: inset 0 -1px 0 var(--ui-border);
}

.login-form .login-form__kind {
  min-height: 0;
  padding: 8px 0;
  border: 0;
  border-bottom: 3px solid transparent;
  border-radius: var(--ui-radius) var(--ui-radius) 0 0;
  background: transparent;
  color: var(--ui-text-muted);
  font-size: 15px;
}

.login-form .login-form__kind:hover:not(:disabled) {
  background: transparent;
  color: var(--ui-text);
}

.login-form .login-form__kind--active {
  border-bottom-color: var(--ui-accent);
  color: var(--ui-accent);
}

.login-form__hint { justify-self: center; }

.login-form__forgot {
  justify-self: end;
  margin-top: -8px;
  color: var(--ui-text);
  font-size: 14px;
  text-underline-offset: 4px;
}

/* 信箱後綴：粗體加大，讓使用者清楚只要輸入 @ 前面的部分 */
.login-form__domain {
  padding-right: 12px;
  color: var(--ui-text);
  font-size: 16px;
  font-weight: 700;
  white-space: nowrap;
}
</style>
