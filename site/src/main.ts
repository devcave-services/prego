import { createApp, createSSRApp } from 'vue'
import App from './App.vue'
import { siteAt } from './site'
import './style.css'

const site = await siteAt(location.pathname)
// The built pages come with their HTML ready; in development there's none...
const ready = document.querySelector('#app')!.childElementCount > 0
if (!ready) {
  document.documentElement.lang = site.locale
  document.title = site.copy.meta[site.page].title
}

;(ready ? createSSRApp(App, { site }) : createApp(App, { site })).mount('#app')
