<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";

import { EMAIL_DOMAIN, normalizeEmailPrefix, normalizeExternalEmail, toFullEmail } from "@/modules/auth/utils/email";
import type { LoginKind, RegisterStep } from "@/modules/auth/types/auth.types";
import { PASSWORD_RULE_HINT, isStrongPassword } from "@/modules/profile/constants";

// 註冊與忘記密碼共用：步驟相同（驗證信箱 → 驗證碼 → 第 3 步），reset 的第 3 步只設定新密碼
const props = withDefaults(defineProps<{
  mode?: "register" | "reset";
  // 忘記密碼才有：政大師生輸入 @ 前面，非政大師生輸入完整 email
  initialKind?: LoginKind;
  step: RegisterStep;
  emailPrefix: string;
  loading?: boolean;
  error?: string;
  info?: string;
  // 距離可以重寄驗證碼還剩幾秒
  resendCooldown?: number;
}>(), { mode: "register", initialKind: "nccu", loading: false, error: "", info: "", resendCooldown: 0 });

const isReset = computed(() => props.mode === "reset");
const KINDS: { key: LoginKind; label: string }[] = [
  { key: "nccu", label: "政大師生" },
  { key: "external", label: "非政大師生" }
];
// 註冊只限政大師生
const kind = ref<LoginKind>(props.mode === "reset" ? props.initialKind : "nccu");

const emit = defineEmits<{
  "send-code": [emailPrefix: string];
  "verify-code": [code: string];
  "change-email": [];
  submit: [payload: { name: string; campus_id: string; password: string }];
}>();

// 學生：學號 9 碼數字，就是政大信箱 @ 前面；教職員：編號 6 碼英數字
const STUDENT_ID_PATTERN = /^\d{9}$/;
const STAFF_ID_PATTERN = /^[A-Z0-9]{6}$/;

const emailInput = ref(props.emailPrefix);
const code = ref("");
const form = reactive({
  name: "",
  campus_id: "",
  password: ""
});

const isStudentEmail = computed(() => STUDENT_ID_PATTERN.test(props.emailPrefix));

// 學生的學號就是信箱前綴，先幫忙帶入
watch(
  () => props.step,
  (step) => {
    if (step === "profile" && !form.campus_id && isStudentEmail.value) form.campus_id = props.emailPrefix;
  },
  { immediate: true }
);

const campusIdError = (campusId: string): string => {
  if (isStudentEmail.value) {
    return campusId === props.emailPrefix ? "" : "學號與政大信箱不一致，學生請填寫信箱 @ 前面的學號";
  }
  return STAFF_ID_PATTERN.test(campusId) ? "" : "教職員編號為 6 碼英數字";
};

const confirmPassword = ref("");
const showPassword = ref(false);
const showConfirmPassword = ref(false);
const localError = ref("");

const passwordMismatch = computed(
  () => confirmPassword.value.length > 0 && confirmPassword.value !== form.password
);
// 校外帳號本身就是完整 email
const fullEmail = computed(() => toFullEmail(props.emailPrefix));
const errorMessage = computed(() => localError.value || props.error);

const onSendCode = (): void => {
  if (kind.value === "external") {
    const email = normalizeExternalEmail(emailInput.value);
    if (!email) {
      localError.value = emailInput.value.trim().toLowerCase().endsWith(EMAIL_DOMAIN)
        ? "政大信箱請選擇「政大師生」"
        : "請輸入完整的電子郵件，例如 name@example.com";
      return;
    }
    localError.value = "";
    emit("send-code", email);
    return;
  }
  const emailPrefix = normalizeEmailPrefix(emailInput.value);
  if (!emailPrefix) {
    localError.value = "請輸入 iNCCU 信箱（@ 前面的部分），只能包含英數字與 . _ % + -";
    return;
  }
  localError.value = "";
  emit("send-code", emailPrefix);
};

const onVerifyCode = (): void => {
  const value = code.value.trim().toUpperCase();
  if (value.length !== 8) {
    localError.value = "驗證碼為 8 碼英數字";
    return;
  }
  localError.value = "";
  emit("verify-code", value);
};

const onResend = (): void => {
  code.value = "";
  localError.value = "";
  emit("send-code", props.emailPrefix);
};

const onChangeEmail = (): void => {
  code.value = "";
  localError.value = "";
  emit("change-email");
};

const onSubmit = (): void => {
  if (passwordMismatch.value) return;
  const campusId = form.campus_id.trim().toUpperCase();
  if (!isReset.value) {
    const message = campusIdError(campusId);
    if (message) {
      localError.value = message;
      return;
    }
  }
  if (!isStrongPassword(form.password)) {
    localError.value = `密碼強度不足，${PASSWORD_RULE_HINT}`;
    return;
  }
  localError.value = "";
  emit("submit", { name: form.name.trim(), campus_id: campusId, password: form.password });
};
</script>

<template>
  <div class="register-form">
    <div class="register-form__heading">
      <span class="register-form__eyebrow">SROI</span>
      <h1>{{ isReset ? "忘記密碼" : "註冊" }}</h1>
      <ol class="register-form__steps" :aria-label="isReset ? '重設密碼步驟' : '註冊步驟'">
        <li :class="{ 'register-form__step--active': step === 'email' }">1 驗證信箱</li>
        <li :class="{ 'register-form__step--active': step === 'code' }">2 輸入驗證碼</li>
        <li :class="{ 'register-form__step--active': step === 'profile' }">3 {{ isReset ? "設定新密碼" : "填寫資料" }}</li>
      </ol>
    </div>

    <form v-if="step === 'email'" class="register-form__body" @submit.prevent="onSendCode">
      <div v-if="isReset" class="register-form__kinds" role="tablist" aria-label="帳號身分">
        <button
          v-for="item in KINDS"
          :key="item.key"
          type="button"
          role="tab"
          class="register-form__kind"
          :class="{ 'register-form__kind--active': kind === item.key }"
          :aria-selected="kind === item.key"
          @click="kind = item.key; localError = ''; emailInput = ''"
        >
          {{ item.label }}
        </button>
      </div>

      <p v-if="isReset" class="register-form__info">
        {{ kind === "external" ? "輸入你的帳號（完整的電子郵件）" : "輸入你的 iNCCU 信箱" }}，我們會寄送驗證碼，驗證後即可設定新密碼。
      </p>

      <label v-if="kind === 'external'">
        電子郵件
        <input
          v-model="emailInput"
          type="email"
          placeholder="完整的電子郵件，例如 name@example.com"
          autocomplete="username"
          autocapitalize="off"
          spellcheck="false"
          required
          @input="localError = ''"
        />
      </label>
      <label v-else>
        iNCCU 信箱
        <div class="register-form__email">
          <input
            v-model="emailInput"
            type="text"
            placeholder="輸入 iNCCU 的信箱"
            autocomplete="username"
            autocapitalize="off"
            spellcheck="false"
            required
            @input="localError = ''"
          />
          <span class="register-form__domain">{{ EMAIL_DOMAIN }}</span>
        </div>
      </label>

      <p v-if="errorMessage" class="register-form__error" role="alert">{{ errorMessage }}</p>

      <button type="submit" :disabled="loading">
        {{ loading ? "寄送中..." : "寄送驗證碼" }}
      </button>
    </form>

    <form v-else-if="step === 'code'" class="register-form__body" @submit.prevent="onVerifyCode">
      <p v-if="info" class="register-form__info" role="status">{{ info }}</p>

      <label>
        驗證碼
        <input
          v-model="code"
          class="register-form__code"
          type="text"
          inputmode="text"
          maxlength="8"
          placeholder="8 碼英數字"
          autocomplete="one-time-code"
          autocapitalize="characters"
          spellcheck="false"
          required
          @input="localError = ''"
        />
      </label>

      <p v-if="errorMessage" class="register-form__error" role="alert">{{ errorMessage }}</p>

      <button type="submit" :disabled="loading">
        {{ loading ? "驗證中..." : "驗證" }}
      </button>

      <div class="register-form__links">
        <button
          type="button"
          class="register-form__link"
          :disabled="loading || (resendCooldown ?? 0) > 0"
          @click="onResend"
        >
          {{ (resendCooldown ?? 0) > 0 ? `${resendCooldown} 秒後可重新寄送` : "重新寄送驗證碼" }}
        </button>
        <button type="button" class="register-form__link" :disabled="loading" @click="onChangeEmail">
          更換電子郵件
        </button>
      </div>
    </form>

    <form v-else class="register-form__body" @submit.prevent="onSubmit">
      <p class="register-form__info" role="status">已驗證：{{ fullEmail }}</p>

      <label v-if="!isReset">
        姓名
        <input
          v-model="form.name"
          type="text"
          maxlength="255"
          placeholder="請輸入本名"
          autocomplete="name"
          required
        />
      </label>

      <label v-if="!isReset">
        {{ isStudentEmail ? "學號" : "教職員編號" }}
        <input
          v-model="form.campus_id"
          type="text"
          :maxlength="isStudentEmail ? 9 : 6"
          :placeholder="isStudentEmail ? '9 碼學號' : '6 碼教職員編號'"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          required
          @input="localError = ''"
        />
      </label>

      <label>
        {{ isReset ? "新密碼" : "密碼" }} (長度至少8碼、需要有大小寫字母及數字)
        <div class="register-form__password">
          <input
            v-model="form.password"
            :type="showPassword ? 'text' : 'password'"
            placeholder="輸入密碼"
            autocomplete="new-password"
            required
            @input="localError = ''"
          />
          <button
            type="button"
            class="register-form__password-toggle"
            :aria-label="showPassword ? '隱藏密碼' : '顯示密碼'"
            @click="showPassword = !showPassword"
          >
            {{ showPassword ? "隱藏" : "顯示" }}
          </button>
        </div>
      </label>

      <label>
        確認密碼
        <div class="register-form__password">
          <input
            v-model="confirmPassword"
            :type="showConfirmPassword ? 'text' : 'password'"
            placeholder="再次輸入密碼"
            autocomplete="new-password"
            required
          />
          <button
            type="button"
            class="register-form__password-toggle"
            :aria-label="showConfirmPassword ? '隱藏密碼' : '顯示密碼'"
            @click="showConfirmPassword = !showConfirmPassword"
          >
            {{ showConfirmPassword ? "隱藏" : "顯示" }}
          </button>
        </div>
        <p v-if="passwordMismatch" class="register-form__field-error">密碼與確認密碼不一致</p>
      </label>

      <p v-if="errorMessage" class="register-form__error" role="alert">{{ errorMessage }}</p>

      <button type="submit" :disabled="loading || passwordMismatch">
        {{ isReset ? (loading ? "更新中..." : "更新密碼") : (loading ? "註冊中..." : "註冊") }}
      </button>
    </form>

    <RouterLink class="register-form__back" :to="{ name: 'login' }">
      {{ isReset ? "想起密碼了？回到登入" : "已有帳號？前往登入" }}
    </RouterLink>
  </div>
</template>

<style scoped>
.register-form {
  display: grid;
  gap: 16px;
  width: min(100%, 400px);
}

.register-form__heading {
  display: grid;
  gap: 4px;
  margin-bottom: 4px;
}

.register-form__eyebrow {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

h1,
p {
  margin: 0;
}



.register-form__body {
  display: grid;
  gap: 16px;
}

.register-form__kinds {
  display: flex;
  gap: 24px;
  box-shadow: inset 0 -1px 0 var(--ui-accent);
}

.register-form .register-form__kind {
  min-height: 0;
  padding: 8px 0;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--ui-text-muted);
  font-size: 15px;
}

.register-form .register-form__kind:hover:not(:disabled) {
  background: transparent;
  color: var(--ui-text);
}

.register-form .register-form__kind--active {
  border-bottom-color: var(--ui-border);
  color: var(--ui-text);
}

.register-form__steps {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  color: var(--ui-text-muted);
  font-size: 14px;
}

.register-form__step--active {
  color: var(--ui-text);
  font-weight: 700;
}

.register-form__info {
  font-size: 14px;
  line-height: 1.6;
  color: var(--ui-text-muted);
}

label {
  display: grid;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
}

input {
  width: 100%;
  padding: 5px 0;
  border: 0;
  border-bottom: 1px solid var(--ui-border);
  border-radius: 0;
  background: transparent;
  color: var(--ui-text);
  font: inherit;
  outline: none;
}

input:focus {
  border-bottom-width: 2px;
}

.register-form__password,
.register-form__email {
  display: flex;
  align-items: center;
  border-bottom: 1px solid var(--ui-border);
}

.register-form__password:focus-within,
.register-form__email:focus-within {
  border-bottom-width: 2px;
}

.register-form__password input,
.register-form__email input {
  border-bottom: 0;
  flex: 1;
  min-width: 0;
}

/* 信箱後綴：粗體加大，讓使用者清楚只要輸入 @ 前面的部分 */
.register-form__domain {
  padding-left: 8px;
  color: var(--ui-text);
  font-size: 16px;
  font-weight: 700;
  white-space: nowrap;
}

.register-form__code {
  font-family: "Courier New", monospace;
  font-size: 18px;
  letter-spacing: 0.3em;
  text-transform: uppercase;
}

.register-form__links {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}

.register-form .register-form__link {
  min-height: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ui-text);
  font-size: 14px;
  font-weight: 400;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.register-form .register-form__link:hover:not(:disabled) {
  background: transparent;
}

.register-form .register-form__link:disabled {
  cursor: not-allowed;
  text-decoration: none;
}

.register-form__password-toggle {
  border: 0;
  padding: 0 0 0 12px;
  background: transparent;
  color: var(--ui-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.register-form__password-toggle:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}

.register-form__field-error {
  margin: 0;
  font-size: 14px;
  font-weight: 400;
  color: var(--ui-danger);
}

button {
  min-height: 30px;
  padding: 10px 20px;
  border: 1px solid var(--ui-action);
  background: var(--ui-action);
  color: #fff;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

button:hover:not(:disabled) {
  background: var(--ui-panel);
  color: var(--ui-text);
}

button:disabled {
  cursor: wait;
  opacity: 0.55;
}

.register-form__error {
  border-radius: var(--ui-radius);
  padding: 14px;
  border: 2px solid var(--ui-danger);
  font-size: 14px;
  color: var(--ui-danger);
}

.register-form__back {
  justify-self: center;
  color: var(--ui-text);
  font-size: 14px;
  text-underline-offset: 4px;
}
</style>
