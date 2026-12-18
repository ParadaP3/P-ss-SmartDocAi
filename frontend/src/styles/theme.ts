import type { ThemeConfig } from 'antd';

/** Design tokens กลางของระบบ — Navy / White / Light Gray */
export const colors = {
  navy: '#1E3A5F',
  navyDark: '#14283F',
  navyLight: '#2E5482',
  navySoft: '#E8EEF6',
  white: '#FFFFFF',
  bg: '#F5F7FA',
  border: '#E4E8EE',
  text: '#1F2937',
  textSecondary: '#6B7280',
  success: '#16A34A',
  warning: '#EA8A0C',
  error: '#DC2626',
  info: '#2563EB',
} as const;

/** ชุดสีสำหรับกราฟ (ไล่โทน Navy + สีสถานะ) */
export const chartColors = {
  primary: colors.navy,
  secondary: '#5B8DC9',
  tertiary: '#A9C3E3',
  success: colors.success,
  warning: colors.warning,
  error: colors.error,
  grid: '#EEF1F5',
  axis: '#9CA3AF',
} as const;

export const fontFamily = "'Noto Sans Thai', 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif";

export const appTheme: ThemeConfig = {
  token: {
    colorPrimary: colors.navy,
    colorInfo: colors.info,
    colorSuccess: colors.success,
    colorWarning: colors.warning,
    colorError: colors.error,
    colorBgLayout: colors.bg,
    colorBorderSecondary: colors.border,
    colorText: colors.text,
    colorTextSecondary: colors.textSecondary,
    fontFamily,
    fontSize: 14,
    borderRadius: 8,
    controlHeight: 36,
  },
  components: {
    Layout: {
      siderBg: colors.navyDark,
      headerBg: colors.white,
      bodyBg: colors.bg,
      headerHeight: 60,
      headerPadding: '0 20px',
    },
    Menu: {
      darkItemBg: colors.navyDark,
      darkSubMenuItemBg: colors.navyDark,
      darkItemSelectedBg: colors.navyLight,
      darkItemColor: 'rgba(255,255,255,0.72)',
      darkGroupTitleColor: 'rgba(255,255,255,0.42)',
      itemHeight: 42,
    },
    Card: {
      headerFontSize: 15,
    },
    Table: {
      headerBg: '#F8FAFC',
      headerColor: colors.textSecondary,
    },
  },
};
