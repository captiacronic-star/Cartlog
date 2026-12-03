import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import FirebaseAuthBridgeModal from './components/FirebaseAuthBridgeModal.tsx';
import {OfflineIndicator} from './components/OfflineIndicator.tsx';
import {LanguageProvider} from './i18n/LanguageContext.tsx';
import {isPackagedNativeShell} from './utils/platform.ts';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    const msg = String(event?.reason?.message || event?.reason || '');
    if (msg.includes('WebSocket closed without opened') || msg.includes('@vite/client')) {
      event.preventDefault();
    }
  });

  if (
    !isPackagedNativeShell() &&
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
        // ignore SW registration failure in restricted webviews
      });
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <LanguageProvider>
      <FirebaseAuthBridgeModal />
      <App />
      <OfflineIndicator />
    </LanguageProvider>
  </ErrorBoundary>
);

