# Android file access and MP3 editing

## Required result

The editor changes the source MP3's supported embedded metadata and front-cover picture without re-encoding audio. A database change, staging-file write, or granted system prompt alone does not count as completion.

Implement source access through native Android APIs. Shared media uses content URIs whose permissions and provider capabilities can change. Keep the UI and tag library away from assumptions that every URI resolves to a writable filesystem path.

## Access strategy for the MVP

Discover indexed audio through MediaStore. Request the appropriate audio-read permission for the device/target versions. Use the system image picker for a cover selection instead of requesting broad access to every photo.

An existing audio file may need separate write consent through the supported MediaStore workflow. Adapt the result to an operation ID and revalidate access/source state after permission returns. Do not repeatedly prompt after cancellation or treat read permission as write permission. Consult the current [shared-media guide](https://developer.android.com/training/data-storage/shared/media) for version-specific handling.

Do not request all-files access for the MVP. Explicit SAF directory/file access is a later extension if needed; the [Storage Access Framework guide](https://developer.android.com/training/data-storage/shared/documents-files) describes persisted grants and provider operations. A persisted grant can still become unusable when an item moves or disappears.

## Source capabilities

Check readable state, format/tag support, current write access, and whether the provider supports the necessary file operations. A successful `openInputStream` does not prove a writable or seekable descriptor exists.

The tag engine may support path-based or descriptor-based I/O. Prefer editing a private staged copy when that gives predictable behavior. The commit adapter still needs an explicit strategy for the shared source. If the source provider cannot support the required safe workflow, make the source read-only in this release instead of claiming universal editing support.

## Tag library evaluation

Evaluate the Android TagLib wrapper first. Validate the exact version's supported tag variants, artwork API, descriptor ownership, ABI packaging, and release build. Keep a `TagEngine` interface inside Kotlin so a different library can replace it without changing the UI contract.

Do not implement an ID3 parser/writer from scratch (one narrow exception, decision D-21: the frame-copying writer). Do not introduce a retired or unmaintained dependency merely because its example is short. Multi-format reading can be useful, but enable writing only for verified MP3 cases.

## Field preservation policy

| Change | Required handling |
| --- | --- |
| Omitted patch field | Preserve its existing representation/value where supported. |
| Set a text field | Validate length/encoding and write only the intended semantic field. |
| Clear a field | Remove or clear the relevant frame consistently; verify the native reader reports absence. |
| Set track/disc number | Preserve its existing total and unrelated fields. |
| Unsupported ID3/tag combination | Reject or enter explicit read-only mode until a safe policy exists. |
| Unknown frames/pictures | Preserve them; reject a write that would silently discard them. |
| Legacy duplicate tag values | Apply a documented policy so an older tag cannot expose a stale conflicting value in other readers. |

Preserve ID3 version when the engine can do so safely. Version conversion is a separate explicit behavior requiring tests; do not normalize every file to one version silently. Multivalue fields should preserve their unedited structure even if the MVP form exposes only the primary value.

Require a supported preservation policy for comments, lyrics, ReplayGain/custom frames, and non-front-cover images in the fixture set. If the engine necessarily changes padding or frame ordering, semantic preservation can still pass; audio frames must remain unchanged.

## Write operation lifecycle

```mermaid
stateDiagram-v2
    [*] --> prepared
    prepared --> staging
    staging --> awaitingConsent
    staging --> validating
    awaitingConsent --> validating
    awaitingConsent --> cancelled
    validating --> waitingForPlayback
    waitingForPlayback --> committing
    validating --> committing
    committing --> verifying
    verifying --> succeeded
    committing --> restoring
    verifying --> restoring
    restoring --> failed: original restored
    restoring --> recoveryRequired: restore uncertain
    prepared --> cancelled
    staging --> failed
    validating --> failed
```

The actual implementation may obtain consent earlier when the platform requires it. Preserve the invariants: no source mutation before validation/authority, journal before commit, no cancellation in a critical commit/restore section, and no success without readback. Cover every failure transition in code even where the diagram omits one for space.

### Prepare and stage

Read current metadata and a source revision, validate the patch, and allocate an operation with an idempotent request ID. Copy the source into private staging and retain a recoverable original copy. Estimate free space for original, candidate, artwork, and overhead before mutating anything. Reject if adequate space cannot be established.

Apply tag changes to the candidate. Reopen it to validate intended fields and preserved values. Verify the audio payload with a trusted parser/extractor or equivalent supported invariant. Do not strip arbitrary byte ranges with a naive search for MP3 sync bytes.

### Consent and final validation

Request source-write consent as necessary. Recheck source revision after user interaction and after acquiring a playback/file lease, because another app could have changed the file meanwhile. A conflict returns `SOURCE_CHANGED` and leaves the draft available for reconciliation.

Journal all data required to recover: operation ID, locator, baseline revision, owned staging/backup references, intended patch, current phase, and verification outcome. Keep sensitive metadata and source locators out of general analytics/logs. The journal itself remains private app data.

### Commit

Acquire exclusive per-source application coordination and ensure playback released conflicting descriptors. Persist the committing state before modifying the destination. Use the best supported provider-specific commit mechanism. A private app file can use a safe replacement, but a shared content URI does not imply atomic rename/replace support.

For a provider that requires writing/truncating the existing item, retain the original backup and implement a restore path. Be candid: this is recoverable editing, not an unconditional guarantee against device power loss or provider failure. Limit writable sources to the workflows actually tested.

Do not cancel midway through truncation/copy or kill a worker in a critical section. A Cancel action can be accepted before commit starts and rejected after the critical section begins, with the current phase returned to the UI.

### Verify and finalize

Close writable handles, reopen the source, compare requested fields and picture behavior, and establish audio-payload preservation. Only then set `succeeded` and `sourceIntegrity: verified`. Request provider/catalog refresh and return metadata read directly from the verified source.

If provider/catalog refresh fails after file verification, report a refresh warning without performing the source write again. Keep the successful operation ID so a React retry or app recreation cannot duplicate the edit.

### Restore or recover

On a failed commit or failed verification, try restoring the original through a supported write path and verify the restored source. If restoration succeeds, mark failed with `originalRestored`. If it cannot be verified, mark `recoveryRequired`, retain the backup/journal, and block another write to that source.

On startup, inspect nonterminal journals before enabling another edit. A process death after actual verification but before UI notification should resolve through readback/status, not through blindly repeating the write. Never delete unfinished-operation backups as ordinary cache cleanup.

## Artwork processing

Choose one local image, read its dimensions before full decode, apply orientation, and decode/downsample to a bounded working size. Crop in React or a native helper, then stage a normalized JPEG/PNG under native ownership. Only bounded image data may cross the bridge; complete audio files must stay native.

Proposed limits: allow a maximum input size of 20 MiB and 40 megapixels for the first implementation, crop/output a maximum 1,600-pixel longest edge, and cap embedded output at 2 MiB. These are product defaults to measure and tune, not library guarantees. Reject unsupported/corrupt files with a useful message before decoding excessive memory.

Preserve aspect ratio unless the user crops. Use a square initial crop for album-style covers, with an option to keep the full image. Preview compression/resizing before Save. Do not silently enlarge a tiny image.

Replace only front-cover picture frames; if several front covers exist, replace them with one chosen front cover while preserving back covers and other picture types. Remove-front-cover removes all front-cover pictures, not every embedded image. Files without another front cover show the placeholder after refresh.

Release unused staged images after cancellation or a completed operation. Cleanup should distinguish ordinary picker/crop temporary files from recovery files protected by an unfinished journal.

## UI and lifecycle behavior

The edit form loads direct metadata, not just the catalog cache. Keep a dirty-field patch and one artwork operation. Save is disabled for no changes, validation failure, or an active conflicting operation.

Before editing the currently playing source, explain that saving pauses that track. Keep draft state when a permission dialog is cancelled. During commit, show a stable progress/phase view and avoid a misleading enabled Cancel button. Closing the screen does not prove the native operation stopped.

On resume, query the operation ID. A terminal result determines the UI state; missed events cannot turn a successful file edit into an endless spinner. Retrying a failed catalog refresh must not rerun the file commit.

## Required evidence

Verify edited fixtures with an independent metadata reader and at least one other player after its library refresh. Compare audio payloads and preserved fields/pictures. Inject failure before commit, during destination copy, after source write, during verification, and during restore. Preserve recovery material when integrity remains uncertain.

Use disposable copies for destructive/failure tests. The executing agent must not test write failure against the user's only copy of personal music.
