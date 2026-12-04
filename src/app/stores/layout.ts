import { defineStore } from 'pinia'
import {
  BOTTOM_DEFAULT_HEIGHT as DEFAULT_BOTTOM_HEIGHT,
  BOTTOM_MAX_HEIGHT as MAX_BOTTOM_HEIGHT,
  BOTTOM_MIN_HEIGHT as MIN_BOTTOM_HEIGHT,
  LEFT_DEFAULT_WIDTH as DEFAULT_LEFT_WIDTH,
  LEFT_MAX_WIDTH as MAX_LEFT_WIDTH,
  LEFT_MIN_WIDTH as MIN_LEFT_WIDTH,
  RIGHT_DEFAULT_WIDTH as DEFAULT_RIGHT_WIDTH,
  RIGHT_MAX_WIDTH as MAX_RIGHT_WIDTH,
  RIGHT_MIN_WIDTH as MIN_RIGHT_WIDTH
} from '../layout-metrics'
import type { LayoutSnapshot } from '../services/layout-settings-service'
import type { BottomPanelTab } from '../types'

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * 面板显隐与尺寸状态入口。
 */
export const useLayoutStore = defineStore('layout', {
  state: () => ({
    leftVisible: true,
    rightVisible: true,
    bottomVisible: true,
    leftWidth: DEFAULT_LEFT_WIDTH,
    rightWidth: DEFAULT_RIGHT_WIDTH,
    bottomHeight: DEFAULT_BOTTOM_HEIGHT,
    bottomTab: 'problems' as BottomPanelTab,
    userHiddenLeft: false,
    userHiddenRight: false,
    userHiddenBottom: false
  }),
  actions: {
    setLeftVisible(visible: boolean, manual = true): void {
      this.leftVisible = visible
      if (manual) {
        this.userHiddenLeft = !visible
      }
    },
    setRightVisible(visible: boolean, manual = true): void {
      this.rightVisible = visible
      if (manual) {
        this.userHiddenRight = !visible
      }
    },
    setBottomVisible(visible: boolean, manual = true): void {
      this.bottomVisible = visible
      if (manual) {
        this.userHiddenBottom = !visible
      }
    },
    setLeftWidth(width: number): void {
      this.leftWidth = clamp(width, MIN_LEFT_WIDTH, MAX_LEFT_WIDTH)
    },
    setRightWidth(width: number): void {
      this.rightWidth = clamp(width, MIN_RIGHT_WIDTH, MAX_RIGHT_WIDTH)
    },
    setBottomHeight(height: number): void {
      this.bottomHeight = clamp(height, MIN_BOTTOM_HEIGHT, MAX_BOTTOM_HEIGHT)
    },
    setBottomTab(tab: BottomPanelTab): void {
      this.bottomTab = tab
    },
    applyResponsive(width: number): void {
      this.setLeftVisible(width >= 1280 && !this.userHiddenLeft, false)
      this.setBottomVisible(width >= 1024 && !this.userHiddenBottom, false)
      this.setRightVisible(width >= 800 && !this.userHiddenRight, false)
    },
    reset(): void {
      this.leftVisible = true
      this.rightVisible = true
      this.bottomVisible = true
      this.leftWidth = DEFAULT_LEFT_WIDTH
      this.rightWidth = DEFAULT_RIGHT_WIDTH
      this.bottomHeight = DEFAULT_BOTTOM_HEIGHT
      this.bottomTab = 'problems'
      this.userHiddenLeft = false
      this.userHiddenRight = false
      this.userHiddenBottom = false
    },
    snapshot(): LayoutSnapshot {
      return {
        leftVisible: this.leftVisible,
        rightVisible: this.rightVisible,
        bottomVisible: this.bottomVisible,
        leftWidth: this.leftWidth,
        rightWidth: this.rightWidth,
        bottomHeight: this.bottomHeight,
        bottomTab: this.bottomTab,
        userHiddenLeft: this.userHiddenLeft,
        userHiddenRight: this.userHiddenRight,
        userHiddenBottom: this.userHiddenBottom
      }
    },
    applySnapshot(snapshot: Partial<LayoutSnapshot>): void {
      if (typeof snapshot.leftVisible === 'boolean') {
        this.leftVisible = snapshot.leftVisible
      }
      if (typeof snapshot.rightVisible === 'boolean') {
        this.rightVisible = snapshot.rightVisible
      }
      if (typeof snapshot.bottomVisible === 'boolean') {
        this.bottomVisible = snapshot.bottomVisible
      }
      if (typeof snapshot.leftWidth === 'number') {
        this.setLeftWidth(snapshot.leftWidth)
      }
      if (typeof snapshot.rightWidth === 'number') {
        this.setRightWidth(snapshot.rightWidth)
      }
      if (typeof snapshot.bottomHeight === 'number') {
        this.setBottomHeight(snapshot.bottomHeight)
      }
      if (snapshot.bottomTab) {
        this.bottomTab = snapshot.bottomTab
      }
      if (typeof snapshot.userHiddenLeft === 'boolean') {
        this.userHiddenLeft = snapshot.userHiddenLeft
      }
      if (typeof snapshot.userHiddenRight === 'boolean') {
        this.userHiddenRight = snapshot.userHiddenRight
      }
      if (typeof snapshot.userHiddenBottom === 'boolean') {
        this.userHiddenBottom = snapshot.userHiddenBottom
      }
    }
  }
})
