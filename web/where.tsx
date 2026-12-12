// The desktop app's first screen where it has no Taskdesk service of its own (Windows): the welcome tour's "Where
// should your agents live?" (web/TourWhere.tsx), the same screens as the tour on a Mac or Linux, without "only this
// computer". The app ships this page in resources/web (scripts/build-desktop.mjs) and loads it from
// taskdesk-app://local/where.html while no server is set (electron/main.cjs, electron/apppage.cjs); joining a server,
// setting one up and the setup's live watch go through the same desktop calls as the tour (electron/preload.cjs).
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './tailwind.css';
import './tokens.css';
import './styles.css';
import './featurestyles.ts';
import { localizeKeys } from './keys.ts';
import { startTooltips } from './tooltip.ts';
import { WhereFlow } from './TourWhere.tsx';
import { TourLogo } from './Logo.tsx';

document.documentElement.classList.add('electron');
localizeKeys(document.body);
for (const type of ['dragover', 'drop'] as const) window.addEventListener(type, (e) => e.preventDefault());

function Where() {
  const [warn, setWarn] = useState(false);
  return (
    <div className="tour">
      <div className="tour-top">
        <span className="tour-brand">
          <TourLogo /> Taskdesk
        </span>
      </div>
      <div className="tour-body">
        <WhereFlow warn={warn} setWarn={setWarn} />
      </div>
    </div>
  );
}

startTooltips();
createRoot(document.getElementById('root')!).render(<Where />);
