import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './styles.css';
import './guided.css';

createRoot(document.getElementById('root')!).render(<App />);

// Service worker: offline support + update flow.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !(window as any).__KNOTLY_NO_SW) {
  addEventListener('load', async () => {
    try {
      // A first install claims this page via clients.claim(); that controller
      // change must not reload the app, because it can destroy a draft the
      // user has already started. Only an update replacing an existing
      // controller (the explicit "update ready" flow) reloads.
      const hadController = !!navigator.serviceWorker.controller;
      let offeredUpdate = false;
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const notify = (w: ServiceWorker | null) => {
        if (!w || !navigator.serviceWorker.controller) return;
        offeredUpdate = true;
        dispatchEvent(new CustomEvent('knotly-update', { detail: w }));
      };
      if (reg.waiting && navigator.serviceWorker.controller) notify(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) notify(nw);
        });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // The first-install claim is not a user-approved update; reloading
        // there would discard an upload or draft. An offered update is.
        if (!(hadController || offeredUpdate) || reloaded) return;
        reloaded = true;
        location.reload();
      });
    } catch (e) {
      console.warn('SW registration failed', e);
    }
  });
}
