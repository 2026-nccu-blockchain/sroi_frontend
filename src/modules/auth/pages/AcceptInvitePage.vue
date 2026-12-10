<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import { acceptExternalInvitation, getExternalInvitation } from "@/modules/auth/api/auth.api";
import AuthPageCard from "@/modules/auth/components/AuthPageCard.vue";
import { useAuth } from "@/modules/auth/composables/useAuth";
import type { ExternalInvitationInfo } from "@/modules/auth/types/auth.types";
import { PASSWORD_RULE_HINT, isStrongPassword } from "@/modules/profile/constants";
import { ApiError, toErrorMessage } from "@/shared/api/error-handler";

const INVITE_ERROR_MESSAGES: Record<string, string> = {
  "10006": "此電子郵件已經建立過帳號，請直接登入",
  "10010": "密碼強度不夠",
  "10035": "此帳號已被停權。如有疑問請聯絡管理員。",
  "10039": "邀請連結已失效（超過 7 天、已使用，或已被重新寄送），請聯絡管理員重新寄送邀請。"
};

const route = useRoute();
const router = useRouter();
const { login, logout } = useAuth();

const token = typeof route.query.token === "string" ? route.query.token : "";
const invitation = ref<ExternalInvitationInfo | null>(null);
const loading = ref(true);
const pageError = ref("");

const form = reactive({ name: "", password: "", confirmPassword: "" });
const showPassword = ref(false);
const submitting = ref(false);
const error = ref("");

const passwordMismatch = computed(() => form.confirmPassword.length > 0 && form.confirmPassword !== form.password);

const toMessage = (err: unknown): string =>
  err instanceof ApiError && err.statusCode && INVITE_ERROR_MESSAGES[err.statusCode]
    ? INVITE_ERROR_MESSAGES[err.statusCode]
    : toErrorMessage(err);

onMounted(async () => {
  if (!token) {
    pageError.value = INVITE_ERROR_MESSAGES["10039"];
    loading.value = false;
    return;
  }
  try {
    invitation.value = (await getExternalInvitation(token)).invitation;
  } catch (err) {
    pageError.value = toMessage(err);
  } finally {
    loading.value = false;
  }
});

const handleSubmit = async (): Promise<void> => {
  if (!invitation.value || passwordMismatch.value) return;
  if (!form.name.trim()) {
    error.value = "請輸入姓名";
    return;
  }
  if (!isStrongPassword(form.password)) {
    error.value = `密碼強度不足，${PASSWORD_RULE_HINT}`;
    return;
  }

  submitting.value = true;
  error.value = "";
  const email = invitation.value.email;
  try {
    await acceptExternalInvitation({ token, name: form.name.trim(), password: form.password });
  } catch (err) {
    error.value = toMessage(err);
    submitting.value = false;
    return;
  }

  // 帳號建立完成，直接用新帳號登入（如果瀏覽器原本登入別的帳號，先登出）
  try {
    logout();
    await login({ email, password: form.password });
    await router.push("/workspace/projects");
  } catch {
    await router.push({ name: "login" });
  } finally {
    submitting.value = false;
  }
};
</script>

<template>
  <AuthPageCard class="invite">
    <template #intro>
      <div class="invite__summary">
        <h2>校外人士邀請</h2>
        <dl v-if="invitation" class="invite__info">
          <div>
            <dt>帳號</dt>
            <dd>{{ invitation.email }}</dd>
          </div>
          <div>
            <dt>所屬單位</dt>
            <dd>{{ invitation.organization }}</dd>
          </div>
          <div>
            <dt>使用期限</dt>
            <dd>完成設定後 {{ invitation.valid_years }} 年</dd>
          </div>
        </dl>
      </div>
    </template>

    <section class="auth-form" aria-labelledby="invite-title">
      <h1 id="invite-title" class="auth-form__title">設定帳號</h1>

      <p v-if="loading" class="auth-form__note" role="status">正在載入邀請資訊…</p>
      <template v-else-if="pageError">
        <p class="auth-form__error" role="alert">{{ pageError }}</p>
        <RouterLink class="auth-form__back" :to="{ name: 'login' }">前往登入</RouterLink>
      </template>

      <form v-else-if="invitation" class="invite__body" @submit.prevent="handleSubmit">
        <label class="auth-form__field">
          姓名
          <input v-model="form.name" type="text" maxlength="255" placeholder="請輸入本名" autocomplete="name" required />
        </label>

        <div class="auth-form__field">
          <label for="invite-password">密碼</label>
          <div class="auth-form__input-row">
            <input
              id="invite-password"
              v-model="form.password"
              :type="showPassword ? 'text' : 'password'"
              placeholder="輸入密碼"
              autocomplete="new-password"
              aria-describedby="invite-password-hint"
              required
              @input="error = ''"
            />
            <button type="button" class="auth-form__toggle"
              :aria-label="showPassword ? '隱藏密碼' : '顯示密碼'"
              @click="showPassword = !showPassword">
              {{ showPassword ? "隱藏" : "顯示" }}
            </button>
          </div>
          <p id="invite-password-hint" class="auth-form__note">{{ PASSWORD_RULE_HINT }}</p>
        </div>
        <div>
          <dt>使用期限</dt>
          <dd>完成設定後 {{ invitation.valid_years }} 年</dd>
        </div>
      </dl>

      <label>
        姓名
        <input v-model="form.name" type="text" maxlength="255" placeholder="請輸入本名" autocomplete="name" required />
      </label>

        <div class="auth-form__field">
          <label for="invite-confirm-password">確認密碼</label>
          <input
            id="invite-confirm-password"
            v-model="form.confirmPassword"
            :type="showPassword ? 'text' : 'password'"
            placeholder="再次輸入密碼"
            autocomplete="new-password"
            :aria-invalid="passwordMismatch"
            :aria-describedby="passwordMismatch ? 'invite-password-mismatch' : undefined"
            required
          />
          <p v-if="passwordMismatch" id="invite-password-mismatch" class="invite__field-error">密碼與確認密碼不一致</p>
        </div>

        <p v-if="error" class="auth-form__error" role="alert">{{ error }}</p>

        <button class="auth-form__submit" type="submit" :disabled="submitting || passwordMismatch">
          {{ submitting ? "註冊中..." : "完成註冊" }}
        </button>
        <p class="auth-form__note">之後請在登入頁選擇「非政大師生」，以完整的電子郵件登入。</p>
      </form>
    </section>
  </AuthPageCard>
</template>

<style scoped>
.invite__summary h2 { margin: 0 0 16px; font-size: clamp(24px, 3vw, 34px); }
.invite__info { display: grid; margin: 0; border-top: 1px solid #ffffff55; }
.invite__info div { display: grid; grid-template-columns: 4.5em minmax(0, 1fr); align-items: baseline; gap: 12px; padding: 10px 0; border-bottom: 1px solid #ffffff55; font-size: 15px; line-height: 1.5; }
.invite__info dt { color: var(--ui-on-dark-muted); }
.invite__info dd { margin: 0; font-weight: 700; overflow-wrap: anywhere; }
.invite__body { display: grid; gap: 16px; }
.invite__field-error { margin: 0; color: var(--ui-danger); font-size: 14px; font-weight: 400; }
</style>
