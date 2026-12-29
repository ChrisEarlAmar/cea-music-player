import { Cover } from '../ui/Cover';
import { Icon, type IconName } from '../ui/icons';
import { IconButton } from '../ui/parts';
import { useApp, type Tab } from './context';
import { SkipButton } from './SkipButton';

const items: Array<[Tab, string, IconName]> = [
  ['library', 'Library', 'note'], ['favorites', 'Favorites', 'heart'],
  ['playlists', 'Playlists', 'list'], ['settings', 'Settings', 'settings'],
];

export function NavBar({ active }: { active: Tab }) {
  const { go } = useApp();
  return (
    <nav className="navbar" aria-label="Main">
      {items.map(([tab, label, icon]) => (
        <button key={tab} type="button" aria-current={tab === active ? 'page' : undefined} onClick={() => go({ name: tab })}>
          <span className="nav-pill"><Icon name={icon} size={22} /></span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

export function MiniPlayer() {
  const { snapshot, current, services, run, go } = useApp();
  const entry = snapshot?.queue.find((item) => item.entryId === snapshot.currentEntryId);
  if (!snapshot || !entry) return null;
  return (
    <div className="mini">
      <button type="button" className="mini-main" onClick={() => go({ name: 'nowPlaying' })} aria-label={`Open player: ${entry.title}`}>
        <Cover of={current ?? entry} size={128} className="size-12 rounded-full" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{entry.title}</span>
          <span className="block truncate text-[13px]">{entry.artist || 'Unknown artist'}</span>
        </span>
      </button>
      <IconButton
        variant="primary" className="rounded-[16px]!" icon={snapshot.isPlaying ? 'pause' : 'play'}
        label={snapshot.isPlaying ? 'Pause' : 'Play'}
        onClick={() => run(() => (snapshot.isPlaying ? services.playback.pause() : services.playback.play()))}
      />
      <SkipButton direction="next" className="icon-btn btn-plain" />
    </div>
  );
}
