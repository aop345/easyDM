import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import 'element-plus/theme-chalk/dark/css-vars.css'
import { initializeTheme } from './app/services/theme-service'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import './styles/app.css'
import App from './App.vue'

initializeTheme()
createApp(App).use(createPinia()).use(ElementPlus).mount('#app')
