<!-- 登录页面 -->
<!-- 实现思路：居中的登录卡片，输入用户名/密码后调用登录接口，成功后跳转工作台 -->
<template>
  <div class="login-page">
    <el-card class="login-card">
      <div class="login-header">
        <div class="logo-icon">智</div>
        <h1>智览 AI 情报分析</h1>
        <p>金融情报自动化分析与推送平台</p>
      </div>

      <el-form :model="form" :rules="rules" ref="formRef" @keyup.enter="handleLogin">
        <el-form-item prop="username">
          <el-input v-model="form.username" placeholder="用户名" :prefix-icon="User" />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            placeholder="密码"
            :prefix-icon="Lock"
            show-password
          />
        </el-form-item>
        <el-button type="primary" :loading="loading" class="login-btn" @click="handleLogin">
          登 录
        </el-button>
      </el-form>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { User, Lock } from '@element-plus/icons-vue';
import { ElMessage, FormInstance, FormRules } from 'element-plus';
import { useAuthStore } from '@/stores/auth';

// 路由与状态
const router = useRouter();
const authStore = useAuthStore();

// 表单引用与加载态
const formRef = ref<FormInstance>();
const loading = ref(false);

// 表单数据
const form = reactive({
  username: '',
  password: '',
});

// 表单校验规则
const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

/**
 * 处理登录
 * 校验表单 -> 调用 store.login -> 跳转工作台
 */
async function handleLogin() {
  if (!formRef.value) return;
  await formRef.value.validate(async (valid) => {
    if (!valid) return;
    loading.value = true;
    try {
      await authStore.login(form.username, form.password);
      ElMessage.success('登录成功');
      router.push('/dashboard');
    } catch (error) {
      ElMessage.error((error as Error).message);
    } finally {
      loading.value = false;
    }
  });
}
</script>

<style scoped>
/* 登录页背景 */
.login-page {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, var(--c-primary-dark) 0%, var(--c-primary) 55%, var(--c-primary-light) 100%);
}

/* 登录卡片 */
.login-card {
  width: 400px;
  padding: 8px 16px;
  border-radius: 16px;
  box-shadow: 0 12px 40px rgba(15, 23, 42, 0.28);
  border: none;
}

.login-header {
  text-align: center;
  margin-bottom: 22px;
  margin-top: 10px;
}

.logo-icon {
  width: 58px;
  height: 58px;
  margin: 0 auto 12px;
  border-radius: 15px;
  background: linear-gradient(135deg, var(--c-primary), var(--c-primary-light));
  color: #fff;
  font-size: 28px;
  font-weight: bold;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 6px 16px rgba(29, 78, 216, 0.4);
}

.login-header h1 {
  font-size: 24px;
  color: var(--c-text);
  letter-spacing: 1px;
}

.login-header p {
  font-size: 13px;
  color: var(--c-text-2);
  margin-top: 6px;
}

.login-btn {
  width: 100%;
  margin-top: 8px;
  height: 42px;
  font-size: 15px;
  background: var(--c-primary);
  border-color: var(--c-primary);
}
</style>
