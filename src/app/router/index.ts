import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";

import AuthLayout from "@/layouts/AuthLayout.vue";
import MainLayout from "@/layouts/MainLayout.vue";
import LoginPage from "@/modules/auth/pages/LoginPage.vue";
import RegisterPage from "@/modules/auth/pages/RegisterPage.vue";
import ForgotPasswordPage from "@/modules/auth/pages/ForgotPasswordPage.vue";
import AcceptInvitePage from "@/modules/auth/pages/AcceptInvitePage.vue";
import ProjectCatalogPage from "@/modules/workspace/pages/ProjectCatalogPage.vue";
import FormLayout from "@/layouts/FormLayout.vue";
import FormBuilderPage from "@/modules/forms/pages/FormBuilderPage.vue";
import FormResponsesPage from "@/modules/forms/pages/FormResponsesPage.vue";
import PublicFormPage from "@/modules/forms/pages/PublicFormPage.vue";
import ProfilePage from "@/modules/profile/pages/ProfilePage.vue";
import ProfileEditPage from "@/modules/profile/pages/ProfileEditPage.vue";
import EnrollmentVerifyPage from "@/modules/profile/pages/EnrollmentVerifyPage.vue";
import ProxyVariablesPage from "@/modules/proxy-variables/pages/ProxyVariablesPage.vue";
import MyGroupsPage from "@/modules/workspace/pages/MyGroupsPage.vue";
import NewGroupPage from "@/modules/workspace/pages/NewGroupPage.vue";
import GroupDetailPage from "@/modules/workspace/pages/GroupDetailPage.vue";
import GroupSettingsPage from "@/modules/workspace/pages/GroupSettingsPage.vue";
import MyProjectsPage from "@/modules/workspace/pages/MyProjectsPage.vue";
import ProjectEditPage from "@/modules/workspace/pages/ProjectEditPage.vue";
import ProjectSroiPage from "@/modules/workspace/pages/ProjectSroiPage.vue";
import { registerRouterGuards } from "@/app/router/guards";
import AdminGroupDetailPage from "@/modules/admin/pages/AdminGroupDetailPage.vue";
import AdminGroupsPage from "@/modules/admin/pages/AdminGroupsPage.vue";
import AdminProjectsPage from "@/modules/admin/pages/AdminProjectsPage.vue";
import AdminUserDetailPage from "@/modules/admin/pages/AdminUserDetailPage.vue";
import AdminEnrollmentsPage from "@/modules/admin/pages/AdminEnrollmentsPage.vue";
import AdminUsersPage from "@/modules/admin/pages/AdminUsersPage.vue";
import { ADMIN_ROLES, WORKSPACE_ROLES } from "@/modules/auth/constants";
import NotFoundPage from "@/shared/pages/NotFoundPage.vue";

const routes: RouteRecordRaw[] = [
  {
    path: "/workspace/projects/:projectId/form",
    component: FormLayout,
    // 已發布的專案任何登入使用者都能檢視（含表單），能不能看由後端判斷；只有新增表單限工作區角色
    children: [
      {
        path: "new",
        name: "form-builder-new",
        component: FormBuilderPage,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: ":formId/edit",
        name: "form-builder-edit",
        component: FormBuilderPage
      },
      {
        path: ":formId/responses",
        name: "form-responses",
        component: FormResponsesPage
      }
    ]
  },
  {
    path: "/forms",
    redirect: { name: "my-projects" }
  },
  {
    path: "/forms/new",
    redirect: { name: "my-projects" }
  },
  {
    path: "/forms/:publicToken",
    name: "public-form",
    component: PublicFormPage,
    meta: { public: true }
  },
  {
    // 在學驗證：需要驗證的學生只能進這頁，不放在主畫面（側邊欄）裡
    path: "/enrollment-verify",
    component: AuthLayout,
    children: [
      {
        path: "",
        name: "enrollment-verify",
        component: EnrollmentVerifyPage
      }
    ]
  },
  {
    path: "/auth",
    component: AuthLayout,
    children: [
      {
        path: "login",
        name: "login",
        component: LoginPage,
        meta: { public: true }
      },
      {
        path: "register",
        name: "register",
        component: RegisterPage,
        meta: { public: true }
      },
      {
        path: "forgot-password",
        name: "forgot-password",
        component: ForgotPasswordPage,
        meta: { public: true }
      },
      {
        // 校外人士邀請信的連結：設定姓名與密碼後才建立帳號
        path: "accept-invite",
        name: "accept-invite",
        component: AcceptInvitePage,
        meta: { public: true }
      }
    ]
  },
  {
    path: "/",
    component: MainLayout,
    children: [
      {
        path: "",
        name: "home",
        redirect: (to) => to.query.tab === "review"
          ? { name: "project-catalog", query: to.query }
          : { name: "my-projects" }
      },
      {
        path: "project-catalog",
        name: "project-catalog",
        component: ProjectCatalogPage
      },
      {
        path: "workspace/projects",
        name: "my-projects",
        component: MyProjectsPage,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "workspace/projects/new",
        name: "project-new",
        component: ProjectEditPage,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "workspace/projects/:projectId/edit",
        // 共用資料庫的已發布專案也用這頁檢視，所以不限角色；能不能看由後端判斷
        name: "project-edit",
        component: ProjectEditPage
      },
      {
        path: "workspace/projects/:projectId/stakeholders/:stakeholderId/sroi",
        name: "stakeholder-sroi",
        component: ProjectSroiPage
      },
      {
        path: "workspace/groups",
        name: "my-groups",
        component: MyGroupsPage,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "workspace/groups/new",
        name: "new-group",
        component: NewGroupPage,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "workspace/groups/:groupId",
        name: "group-detail",
        component: GroupDetailPage,
        props: true,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "workspace/groups/:groupId/settings",
        name: "group-settings",
        component: GroupSettingsPage,
        props: true,
        meta: { roles: WORKSPACE_ROLES }
      },
      {
        path: "profile",
        name: "profile",
        component: ProfilePage
      },
      {
        path: "profile/edit",
        name: "profile-edit",
        component: ProfileEditPage
      },
      {
        path: "admin/users",
        name: "admin-users",
        component: AdminUsersPage,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/users/:userId",
        name: "admin-user-detail",
        component: AdminUserDetailPage,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/enrollments",
        name: "admin-enrollments",
        component: AdminEnrollmentsPage,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/groups",
        name: "admin-groups",
        component: AdminGroupsPage,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/groups/:groupId",
        name: "admin-group-detail",
        component: AdminGroupDetailPage,
        props: true,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/groups/:groupId/settings",
        name: "admin-group-settings",
        component: GroupSettingsPage,
        // 沿用組長的設定頁，以管理員模式開啟
        props: (route) => ({ groupId: String(route.params.groupId), admin: true }),
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "admin/projects",
        name: "admin-projects",
        component: AdminProjectsPage,
        meta: { roles: ADMIN_ROLES }
      },
      {
        path: "proxy-variables",
        name: "proxy-variables",
        component: ProxyVariablesPage
      }
    ]
  },
  {
    // 其他沒有對應的網址都顯示 404；設為 public，未登入也看得到而不是被導去登入頁
    path: "/:pathMatch(.*)*",
    component: AuthLayout,
    children: [
      {
        path: "",
        name: "not-found",
        component: NotFoundPage,
        meta: { public: true }
      }
    ]
  }
];

export const router = createRouter({
  history: createWebHistory(),
  routes
});

registerRouterGuards(router);
