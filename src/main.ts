import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

const query = new URLSearchParams(location.search)
if (query.has('vary')) {
  // The variation workshop (src/lib/bonsai/variationDemo.ts), loaded only when asked for.
  void import('./lib/bonsai/variationDemo').then(m => m.start(document.getElementById('app') as HTMLElement))
} else if (query.has('shelf')) {
  // The shelf of surfaces, a workshop view (surfaces.ts); its own chunk.
  void import('./lib/bonsai/shelf').then(m => m.openShelf(document.getElementById('app') as HTMLElement))
} else {
  createApp(App).mount('#app')
}
