import { Capacitor } from '@capacitor/core';
import '@fontsource-variable/roboto-flex';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { nativeDatabase } from './adapters/database/native';
import { musicLibrary, musicTags, playback } from './adapters/native';
import { App } from './app/App';
import type { Services } from './app/context';
import './styles/index.css';

const services: Services = { library: musicLibrary, playback, tags: musicTags, db: nativeDatabase };

// Native features are never faked: the browser only shows that they are unavailable.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {Capacitor.getPlatform() === 'android' ? (
      <App services={services} />
    ) : (
      <main className="p-4">
        <h1 className="text-2xl font-bold">CEA Music Player</h1>
        <p>Music access, background playback and tag editing need the Android app. None of them run in a browser.</p>
      </main>
    )}
  </StrictMode>,
);
