import { defineStore } from 'pinia'

/**
 * 帮助、关于与打赏弹窗的显示状态。
 */
export const useHelpStore = defineStore('help', {
  state: () => ({
    aboutVisible: false,
    donateVisible: false,
    manualVisible: false
  }),
  actions: {
    openAbout(): void {
      this.aboutVisible = true
    },
    openDonate(): void {
      this.donateVisible = true
    },
    openManual(): void {
      this.manualVisible = true
    }
  }
})
