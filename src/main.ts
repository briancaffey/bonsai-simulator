import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

const query = new URLSearchParams(location.search)
if (query.has('vary')) {
  // The variation workshop (src/lib/bonsai/variationDemo.ts), loaded only when asked for.
  void import('./lib/bonsai/variationDemo').then(m => m.start(document.getElementById('app') as HTMLElement))
} else {
  createApp(App).mount('#app')
}
