import React, { useEffect, useState } from 'react';
import { StoreProvider, useStore, useRoute, go } from './store';
import { Icon } from './icons';
import { Home, Library, Projects, Settings } from './Pages';
import { Create } from './Create';
import { Editor } from './Editor';
import { ProjectPage } from './Project';
import { Weave } from './Weave';
import { Learn } from '../learn/Learn';

function Shell() {
  const { ready, t, toastMsg } = useStore();
  const r = useRoute();
  const [update, setUpdate] = useState<ServiceWorker | null>(null);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const on = (e: any) => setUpdate(e.detail);
    addEventListener('knotly-update', on);
    const net = () => setOffline(!navigator.onLine);
    addEventListener('online', net);
    addEventListener('offline', net);
    return () => { removeEventListener('knotly-update', on); removeEventListener('online', net); removeEventListener('offline', net); };
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [r.join('/')]);
  if (!ready) return <div className="splash"><div className="spinner" /></div>;
  const [a, b] = r;
  const full = a === 'weave' || a === 'create' || a === 'edit' || a === 'project';
  let page: React.ReactNode;
  switch (a) {
    case undefined: page = <Home />; break;
    case 'create': page = <Create />; break;
    case 'edit': page = <Editor id={b} />; break;
    case 'project': page = <ProjectPage id={b} />; break;
    case 'weave': page = <Weave id={b} />; break;
    case 'library': page = <Library itemId={b} />; break;
    case 'projects': page = <Projects />; break;
    case 'learn': page = <Learn lessonId={b} subId={r[2]} />; break;
    case 'settings': page = <Settings />; break;
    default: page = <Home />;
  }
  // Four primary destinations: Home, Create, Projects, Learn. Library is a
  // sub-flow of Create/Home and Settings is reached from the Home header.
  const tab = a === undefined ? 'home' : a === 'create' || a === 'edit' ? 'create' : a === 'library' ? 'home' : a === 'projects' || a === 'project' || a === 'weave' ? 'projects' : a === 'learn' ? 'learn' : '';
  return (
    <div className={`app ${full ? 'fullscreen' : ''}`}>
      {offline && <div className="offline-pill"><Icon name="wifiOff" size={14} /> {t('offline')}</div>}
      <main id="main">{page}</main>
      {update && (
        <div className="update-bar" role="status">
          <span>{t('updateReady')}</span>
          <button className="btn btn-primary btn-sm" onClick={() => { update.postMessage('skipWaiting'); }}>{t('reload')}</button>
        </div>
      )}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
      {!full && (
        <nav className="bottomnav" aria-label="main">
          {[
            ['home', '', 'home', t('home')],
            ['create', 'create', 'create', t('create')],
            ['projects', 'projects', 'spool', t('projects')],
            ['learn', 'learn', 'learn', t('learn')],
          ].map(([k, path, icon, label]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => go(path)} aria-current={tab === k ? 'page' : undefined}>
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
