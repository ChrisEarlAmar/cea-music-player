# Playback, queue behavior, and Android lifecycle

## Native ownership

The native player owns the active timeline, queue, audio focus, media session, and restoration snapshot. React cannot be required for the next song to start or for a lock-screen pause command to work.

Adopt a playback plugin only after its required behaviors pass the evaluation matrix. If a custom implementation is necessary, follow the selected stable Media3 release's service/session model. The Android [background playback guide](https://developer.android.com/media/media3/session/background-playback) describes hosting the player and media session in a service, separate from the Activity.

One session owns playback. Do not start an HTML audio element alongside native audio, add a second media-controls session, or use a generic background runner to imitate a playback service.

## Playback state

Separate transport readiness from whether audio is currently playing. A loaded, paused item can be `ready` and `isPlaying: false`; a buffering player may have play intention without producing audio. Convert vendor states consistently through the adapter.

| Condition | UI behavior |
| --- | --- |
| No queue/current item | Hide or disable the mini-player's transport actions. |
| Loading first item | Show the chosen metadata and a loading state; avoid inventing progress. |
| Ready and paused | Show Play and the stored/native position. |
| Playing | Show Pause and advance the displayed progress from recent native samples. |
| Buffering | Keep current metadata visible and indicate waiting without resetting to zero. |
| End of queue | Keep the last item visible, paused at its end; Play follows the restart policy. |
| Unrecoverable item error | Explain the item failure and apply the bounded skip/error policy. |

Playback commands can fail asynchronously after acceptance. Observe the native snapshot and errors rather than assuming a resolved JavaScript call means sound is audible.

## Queue identities and order

Every queue occurrence gets a unique `entryId`, even when the same `trackId` appears several times. Keep a canonical order and an effective playback order. In shuffle mode, `playbackOrder` reports the effective order while `queue` retains canonical entries.

The Queue screen defaults to effective upcoming order and clearly identifies the current item. Moving entries while shuffled must have a defined implementation: for the MVP, disable drag reorder while shuffle is on and provide a visible explanation/action to turn shuffle off. This avoids pretending that canonical reordering predicts shuffled playback.

Repeat mode is native. Repeat-one applies to natural end-of-item transitions; an explicit Next moves forward under the chosen queue policy. Previous restarts the current item when position exceeds a proposed 3,000 ms threshold; otherwise it selects the prior entry. Keep that threshold in one configuration constant and test the boundary.

## Command semantics

| Action | Required behavior |
| --- | --- |
| Play track from a list | Replace queue with that browsing context, select the chosen entry, and start explicitly. |
| Play an album | Use deterministic disc/track ordering; respect the explicit shuffle action if selected. |
| Play next | Atomically insert after the current effective item; if idle/empty, load paused unless the action explicitly requests play. |
| Add to queue | Append without starting or interrupting current playback. |
| Remove a noncurrent entry | Remove only that occurrence and preserve current position. |
| Remove current entry | If playing, continue to the next available item at zero; if paused, select next paused. Empty queue stops playback. |
| Reorder | Target entry IDs with an expected revision; preserve current item's position. |
| Seek | Clamp to valid bounds; if duration is unknown, use engine-supported seekability and provide the correct disabled state. |
| Turn shuffle on | Keep current entry/position; shuffle remaining eligible entries natively. |
| Turn shuffle off | Restore canonical order without restarting the current item. |
| Repeat all | At natural end, wrap to the first eligible item in the effective order. |
| Repeat off, end reached | Stop naturally and retain the last snapshot. A subsequent Play restarts the current ended item at zero. |

An explicit Next at the final entry with repeat off leaves the player ended/paused; repeat-all wraps. A Previous at the first entry restarts it at zero. Record any engine-specific differences that require adapter logic instead of exposing inconsistent controls.

For unavailable files, attempt the next eligible entry at most once per queue traversal. Stop and report when no playable items remain. A corrupt single-item repeat queue must not spin indefinitely or flood notifications.

## React reconnection

Register listeners, buffer received snapshots during initial reconciliation, and request a native snapshot. Choose the newest sequence within the active session, then discard stale updates. On a changed session ID, reset sequencing and rehydrate from native state.

Listener registration and snapshot retrieval may interleave. Avoid loading an old snapshot after a newer event, and avoid treating the first observed service restart as stale just because its sequence restarted at zero. Remove listeners when their owner disposes; mounting a second screen must not create a second native player.

Use a lightweight UI timer only to animate progress between samples while visible. Seek, pause, skip, buffering, and resume snap back to authoritative native samples. Never extrapolate past known duration or continue visual progress after the state becomes paused.

## Android service and external controls

The selected implementation must declare the appropriate media-playback foreground-service type and version-appropriate permissions. Confirm the manifest merge result and target-SDK requirements through official docs during setup. Let the native media session supply transport actions and metadata.

Android controls the appearance and available layout of system media controls. Custom React theming does not imply full control over notification colors or lock-screen artwork. Send accurate title, artist, album, artwork, duration, and supported actions; verify the actual device output.

The MVP does not require a permanently running idle service. Stopping/pausing for long periods can release resources according to the engine/session policy. Explicit user Force stop must be respected. Do not start playback automatically after boot.

## Audio focus and outputs

Enable the native engine's supported audio-focus handling. Document its transient-loss and ducking behavior. Resume after a temporary interruption only if the app was playing before it and the chosen Android policy allows it; never resume after a user pause that occurred during the interruption.

Pause on a noisy-output event such as wired headphones disconnecting. Verify Bluetooth disconnect behavior on hardware. Do not resume merely because a Bluetooth device reconnects unless a later user setting explicitly enables it. System media-button requests still need normal focus/service checks.

Test music started by another application, a temporary interruption, manual pause during an interruption, headphones unplugged, and output route changes. Emulator success does not establish Bluetooth correctness.

## Persistence and process recreation

Native code checkpoints queue changes immediately and position at bounded intervals, pause, and service lifecycle transitions. A proposed initial interval is five seconds while playing; measure write frequency and restoration accuracy. The acceptance budget can allow up to that interval of position loss on abrupt termination.

Restoration validates snapshot format and locators. Skip or mark unavailable items without discarding the entire user queue unnecessarily. Restore paused on ordinary cold launch; a valid Android media-resumption command can request explicit playback through the supported service path.

Swiping away an Activity, process death, and Force stop are different scenarios. Record observed behavior separately. The product should keep playing when its interface disappears under supported service behavior, but cannot guarantee survival of explicit user termination or every vendor's battery policy.

## Editing an active file

Before committing a write, coordinate a native per-source lease with playback. The writer must know the engine has released descriptors that could race a source rewrite. A JavaScript Pause call alone does not establish descriptor release.

Preserve queue IDs, current entry, position, modes, and play intention. The conservative MVP behavior pauses/releases the active source for editing and leaves it paused after success; the user resumes explicitly. Explain this before Save when editing the current track.

After verified success, update native metadata for every queue occurrence of the track, version artwork, and reopen only when requested. If the selected plugin cannot safely release/reload a source and refresh metadata, close that gap in a native extension or use the custom playback route. Reject the write with `PLAYBACK_BUSY` rather than risking a race.

## Evidence to retain

Save the chosen adapter/version, device/API, queue fixture, screen-off duration, external-control actions, observed result, and relevant sanitized logs. Include a release-variant run. Link results in the status document rather than declaring playback done because the mini-player responds in a browser.
