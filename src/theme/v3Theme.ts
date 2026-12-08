import type { ThemeConfig } from 'antd'

// design/v3/DESIGN-V3.md 第 3 节「antd v5 ConfigProvider 落地要点」。
// 交互色按参考图直接使用源色 #FF684A（参考图 > MD3 默认形态）。
export const v3Theme: ThemeConfig = {
  token: {
    colorPrimary: '#FF684A',
    colorInfo: '#0C6CFF',
    colorSuccess: '#006D2F',
    colorWarning: '#8A5100',
    colorError: '#BA1A1A',
    colorTextBase: '#181C25',
    colorText: '#181C25',
    colorTextSecondary: '#5A6472',
    colorTextTertiary: '#9AA3AF',
    colorBorder: '#E0E3E8',
    colorBorderSecondary: '#EEF0F3',
    colorBgLayout: '#EFF1F3',
    colorBgContainer: '#FFFFFF',
    borderRadius: 4,
    controlHeight: 30,
    fontSize: 13,
    fontFamily:
      "'Noto Sans SC', 'Inter', 'Roboto', 'PingFang SC', 'Microsoft YaHei', sans-serif",
  },
  components: {
    Table: {
      cellPaddingBlockSM: 6,
      cellPaddingInlineSM: 10,
      headerBg: '#FFFFFF',
      rowHoverBg: '#F5F7FA',
      rowSelectedBg: '#FFF5F0',
      rowSelectedHoverBg: '#FEF0E8',
      borderColor: '#EEF0F3',
      cellFontSizeSM: 12.5,
      headerSplitColor: 'transparent',
    },
    Button: {
      fontWeight: 400,
      primaryShadow: 'none',
      defaultShadow: 'none',
      dangerShadow: 'none',
      defaultBorderColor: '#C9CDD4',
      contentFontSizeSM: 12,
    },
    Input: {
      activeBorderColor: '#FF684A',
      hoverBorderColor: '#C9CDD4',
      activeShadow: '0 0 0 3px rgba(255, 104, 74, 0.18)',
      errorActiveShadow: '0 0 0 3px rgba(186, 26, 26, 0.15)',
      paddingInline: 8,
    },
    Select: {
      optionSelectedBg: '#FFF5F0',
      optionActiveBg: '#F5F7FA',
    },
    Radio: { colorPrimary: '#FF684A' },
    Checkbox: { colorPrimary: '#FF684A' },
    Switch: { colorPrimary: '#FF684A' },
    DatePicker: {
      activeBorderColor: '#FF684A',
      activeShadow: '0 0 0 3px rgba(255, 104, 74, 0.18)',
    },
    Modal: { borderRadiusLG: 6 },
    Drawer: { borderRadiusLG: 6, paddingLG: 16 },
    Popconfirm: { borderRadiusLG: 6 },
    Message: { contentBg: '#181C25', colorText: '#FFFFFF', borderRadiusLG: 4 },
    Tabs: {
      itemColor: '#3D4756',
      itemSelectedColor: '#FF684A',
      itemHoverColor: '#FF684A',
      inkBarColor: '#FF684A',
    },
    Menu: {
      itemSelectedBg: '#FFF5F0',
      itemSelectedColor: '#FF684A',
      itemHeight: 34,
    },
    Layout: {
      siderBg: '#FFFFFF',
      headerBg: '#FFFFFF',
      headerHeight: 48,
    },
    Pagination: { itemActiveBg: '#FFF5F0' },
    Form: {
      labelColor: '#5A6472',
      labelFontSize: 12,
      verticalLabelPadding: '0 0 4px',
      itemMarginBottom: 14,
    },
    Tooltip: { colorBgSpotlight: '#181C25' },
  },
}
