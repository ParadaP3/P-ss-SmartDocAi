import { useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Divider, Flex, Form, Input, Tag, Typography } from 'antd';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PATHS } from '@/constants/routes';
import { ROLE_COLOR, ROLE_LABEL } from '@/constants/roles';
import { useAuth } from '@/contexts/AuthContext';
import { USE_MOCK } from '@/services/config';
import { MOCK_ACCOUNTS, MOCK_PASSWORD } from '@/mocks/users';
import logo from '@/assets/logo.png';

interface LoginForm {
  username: string;
  password: string;
  remember: boolean;
}

/** SCREEN 01 — Login (mock: บัญชีทดลอง / Backend: user ในฐานข้อมูล PASS) */
export const LoginPage = () => {
  const [form] = Form.useForm<LoginForm>();
  const { login, isAuthenticated, notice, clearNotice } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = (location.state as { from?: string } | null)?.from ?? PATHS.dashboard;
  if (isAuthenticated) return <Navigate to={from} replace />;

  const onFinish = async (values: LoginForm) => {
    setLoading(true);
    setError(null);
    try {
      const user = await login(values);
      message.success(`ยินดีต้อนรับ ${user.fullName}`);
      navigate(from, { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-brand">
        <img src={logo} alt="P@ss-SmartDocAI ระบบจัดการเอกสารอัจฉริยะ" />
      </div>
      <Card className="login-card" styles={{ body: { padding: '32px 32px 24px' } }} style={{ boxShadow: '0 20px 50px rgba(20,40,63,0.18)' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div className="login-logo" aria-hidden>P</div>
          <Typography.Title level={3} style={{ margin: 0 }}>PASS</Typography.Title>
          <Typography.Text type="secondary">Pass</Typography.Text>
        </div>

        {USE_MOCK && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 20 }}
            title="ระบบจำลอง (Mock Login)"
            description="ใช้สำหรับทดลอง Role ต่าง ๆ เท่านั้น ไม่ใช่ระบบยืนยันตัวตนจริงสำหรับ Production"
          />
        )}

        {notice && !error && <Alert type="info" showIcon title={notice} style={{ marginBottom: 16 }} closable onClose={clearNotice} />}

        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} closable onClose={() => setError(null)} />}

        <Form<LoginForm> form={form} layout="vertical" requiredMark={false} initialValues={{ remember: true }} onFinish={onFinish} size="large">
          <Form.Item
            label="Username"
            name="username"
            rules={[
              { required: true, message: 'กรุณากรอก Username' },
              { min: 3, message: 'Username ต้องมีอย่างน้อย 3 ตัวอักษร' },
            ]}
          >
            <Input prefix={<User size={16} color="#9CA3AF" />} placeholder="ชื่อผู้ใช้" autoComplete="username" />
          </Form.Item>
          <Form.Item
            label="Password"
            name="password"
            rules={[
              { required: true, message: 'กรุณากรอก Password' },
              { min: 6, message: 'Password ต้องมีอย่างน้อย 6 ตัวอักษร' },
            ]}
          >
            <Input.Password
              prefix={<Lock size={16} color="#9CA3AF" />}
              placeholder="รหัสผ่าน"
              autoComplete="current-password"
              iconRender={(visible) => (visible ? <Eye size={16} /> : <EyeOff size={16} />)}
            />
          </Form.Item>
          <Form.Item name="remember" valuePropName="checked" style={{ marginBottom: 16 }}>
            <Checkbox>จดจำฉันไว้ในระบบ (Remember Me)</Checkbox>
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading} icon={<LogIn size={18} />}>
            Sign In
          </Button>
        </Form>

        {USE_MOCK && (
          <>
            <Divider plain style={{ fontSize: 12, color: '#6B7280' }}>บัญชีทดลอง (รหัสผ่าน: {MOCK_PASSWORD})</Divider>
            <Flex wrap gap={8} justify="center">
              {MOCK_ACCOUNTS.map((a) => (
                <Tag
                  key={a.username}
                  color={ROLE_COLOR[a.role]}
                  style={{ cursor: 'pointer', padding: '4px 10px', fontSize: 13 }}
                  onClick={() => {
                    form.setFieldsValue({ username: a.username, password: MOCK_PASSWORD });
                    setError(null);
                  }}
                >
                  {ROLE_LABEL[a.role]}
                </Tag>
              ))}
            </Flex>
          </>
        )}
      </Card>
    </div>
  );
};
