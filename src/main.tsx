import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Recover automatically if a stale cached tab requests an outdated Vite chunk after deploy
window.addEventListener('vite:preloadError', () => {
  window.location.reload();
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
