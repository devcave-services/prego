import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { useTheme } from './composables/useTheme'
import { router } from './router'
import 'vue-sonner/style.css'
import './style.css'

// Applies the stored theme (the `dark` class) before the first render...
useTheme()

createApp(App).use(createPinia()).use(router).mount('#app')
