/**
 * 参与画布可用高度计算的固定栏高。
 */
export const MENU_BAR_HEIGHT = 32
/**
 * 工具栏固定高度。
 */
export const TOOLBAR_HEIGHT = 40
/**
 * 状态栏固定高度。
 */
export const STATUS_BAR_HEIGHT = 24
/**
 * 自绘标题栏高度，系统标题栏模式不使用。
 */
export const TITLE_BAR_HEIGHT = 32

/**
 * 左侧面板默认宽度。
 */
export const LEFT_DEFAULT_WIDTH = 240
/**
 * 左侧面板宽度下限。
 */
export const LEFT_MIN_WIDTH = 180
/**
 * 左侧面板宽度上限。
 */
export const LEFT_MAX_WIDTH = 360

/**
 * 右侧面板默认宽度。
 */
export const RIGHT_DEFAULT_WIDTH = 360
/**
 * 右侧面板宽度下限。
 */
export const RIGHT_MIN_WIDTH = 300
/**
 * 右侧面板宽度上限。
 */
export const RIGHT_MAX_WIDTH = 520

/**
 * 底部面板默认高度。
 */
export const BOTTOM_DEFAULT_HEIGHT = 180
/**
 * 底部面板高度下限。
 */
export const BOTTOM_MIN_HEIGHT = 120
/**
 * 底部面板高度上限。
 */
export const BOTTOM_MAX_HEIGHT = 400

/**
 * UI 设计基准宽度，用于比例换算。
 */
export const DESIGN_WIDTH = 1440
/**
 * UI 设计基准高度，用于比例换算。
 */
export const DESIGN_HEIGHT = 900
/**
 * 主窗口宽度下限。
 */
export const MIN_WINDOW_WIDTH = 1280
/**
 * 主窗口高度下限。
 */
export const MIN_WINDOW_HEIGHT = 720

/**
 * 把布局尺寸注入 CSS，避免组件内重复硬编码。
 */
export const LAYOUT_CSS_VARIABLES: Record<string, string> = {
  '--menu-bar-height': `${MENU_BAR_HEIGHT}px`,
  '--toolbar-height': `${TOOLBAR_HEIGHT}px`,
  '--status-bar-height': `${STATUS_BAR_HEIGHT}px`,
  '--title-bar-height': `${TITLE_BAR_HEIGHT}px`
}
