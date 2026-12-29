import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PlaybackSnapshot } from '../../domain/types';
import type { MusicLibraryPort, MusicTagsPort, PlaybackPort } from '../../ports';

type NativePlayback = Omit<PlaybackPort, 'addSnapshotListener'> & {
  addListener(event: 'snapshot', listener: (snapshot: PlaybackSnapshot) => void): Promise<PluginListenerHandle>;
};

const playbackPlugin = registerPlugin<NativePlayback>('Playback');

export const musicLibrary = registerPlugin<MusicLibraryPort>('MusicLibrary');
export const musicTags = registerPlugin<MusicTagsPort>('MusicTags');

// The Capacitor proxy is not a plain object, so each method is forwarded explicitly.
export const playback: PlaybackPort = {
  getSnapshot: () => playbackPlugin.getSnapshot(),
  setQueue: (options) => playbackPlugin.setQueue(options),
  play: () => playbackPlugin.play(),
  pause: () => playbackPlugin.pause(),
  seekTo: (options) => playbackPlugin.seekTo(options),
  skip: (options) => playbackPlugin.skip(options),
  selectEntry: (options) => playbackPlugin.selectEntry(options),
  insertEntries: (options) => playbackPlugin.insertEntries(options),
  removeEntry: (options) => playbackPlugin.removeEntry(options),
  moveEntry: (options) => playbackPlugin.moveEntry(options),
  setModes: (options) => playbackPlugin.setModes(options),
  refreshTrackMetadata: (options) => playbackPlugin.refreshTrackMetadata(options),
  addSnapshotListener: (listener) => playbackPlugin.addListener('snapshot', listener),
};
