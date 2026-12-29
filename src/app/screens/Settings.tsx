import { Button, Header, Row } from '../../ui/parts';
import { Icon } from '../../ui/icons';
import { useApp, type Appearance } from '../context';

const palettes: Array<[Appearance['palette'], string]> = [['violet', 'Violet'], ['teal', 'Teal'], ['coral', 'Coral']];
const modes: Array<[Appearance['mode'], string]> = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];

export function SettingsScreen() {
  const { appearance, setAppearance, data, access, scanning, scan, services, run, go, recoverable } = useApp();
  return (
    <>
      <Header title="Settings" />
      <h2 className="section-title">Color</h2>
      <div className="segments" role="group" aria-label="Color">
        {palettes.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={appearance.palette === value} onClick={() => setAppearance({ ...appearance, palette: value })}>{label}</button>
        ))}
      </div>
      <h2 className="section-title">Theme</h2>
      <div className="segments" role="group" aria-label="Theme">
        {modes.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={appearance.mode === value} onClick={() => setAppearance({ ...appearance, mode: value })}>{label}</button>
        ))}
      </div>
      <h2 className="section-title">Library</h2>
      <ul className="list">
        <Row title={`${data.tracks.filter((track) => track.available).length} songs available`} subtitle={scanning !== null ? `Scanning… ${scanning}` : `Audio access: ${access}`} lead={<span className="tile"><Icon name="note" /></span>} />
      </ul>
      <div className="flex gap-2 p-3">
        <Button className="flex-1" disabled={scanning !== null} onClick={() => void scan()}>Scan again</Button>
        <Button variant="secondary" className="flex-1" onClick={() => run(() => services.library.openAppSettings())}>App permissions</Button>
      </div>
      {recoverable.length > 0 && (
        <>
          <h2 className="section-title text-error!">Unfinished saves</h2>
          {recoverable.map((operation) => (
            <p key={operation.operationId} className="banner break-all">
              {operation.phase}: {operation.source.uri}. The backup is kept; do not uninstall the app.
            </p>
          ))}
        </>
      )}
      <h2 className="section-title">About</h2>
      <ul className="list">
        <Row title="Diagnostics" subtitle="Plain test screen for the native checks" lead={<span className="tile"><Icon name="settings" /></span>} onClick={() => go({ name: 'diagnostics' })} />
      </ul>
      <p className="hint py-4">CEA Music Player 0.1.0. Favorites and playlists are removed if you uninstall the app.</p>
    </>
  );
}
