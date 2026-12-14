import { mount } from 'svelte';
import App from './app/App.svelte';
import { startThemeSync } from './app/theme';
import './app.css';

const target = document.getElementById('app');

if (!target) {
  throw new Error('App target element #app was not found');
}

// A former root bookmark can refer to either history. Follow the shared screen
// only if the learner chooses v2. Never consult another product's storage here.
const continuation = document.querySelector<HTMLAnchorElement>('[data-continue]');
if (continuation) {
  const followScreen = () => {
    continuation.hash = ['#pronunciation', '#backup'].includes(location.hash) ? '' : location.hash;
  };
  followScreen();
  window.addEventListener('hashchange', followScreen);
}

startThemeSync();

const app = mount(App, { target });

export default app;
