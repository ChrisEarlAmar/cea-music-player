package dev.cea.musicplayer.core

import kotlin.random.Random

/**
 * Queue identity and ordering, independent of the audio engine. `entries` is the
 * canonical order, `order` the effective playback order. Every occurrence has its
 * own entry ID, so duplicate tracks stay independently addressable.
 */
data class QueueState(
    val entries: List<String> = emptyList(),
    val order: List<String> = emptyList(),
    val shuffle: Boolean = false,
    val revision: Long = 0,
) {
    /** Effective order as canonical indices, the form ExoPlayer's ShuffleOrder wants. */
    fun orderIndices(): IntArray {
        val index = entries.withIndex().associate { it.value to it.index }
        return IntArray(order.size) { index.getValue(order[it]) }
    }
}

class QueueException(val code: String) : Exception(code)

object QueueModel {
    const val MAX_ENTRIES = 1000

    fun replace(state: QueueState, ids: List<String>, startId: String?, random: Random = Random): QueueState {
        validate(emptyList(), ids)
        val order = if (state.shuffle) shuffledFrom(ids, startId, random) else ids
        return state.copy(entries = ids, order = order, revision = state.revision + 1)
    }

    /** `afterId == null` appends. */
    fun insert(state: QueueState, ids: List<String>, afterId: String?, expectedRevision: Long): QueueState {
        checkRevision(state, expectedRevision)
        validate(state.entries, ids)
        fun insertInto(list: List<String>): List<String> {
            val at = if (afterId == null) list.size else list.indexOf(afterId) + 1
            return list.subList(0, at) + ids + list.subList(at, list.size)
        }
        if (afterId != null && afterId !in state.entries) throw QueueException("QUEUE_ENTRY_NOT_FOUND")
        val entries = insertInto(state.entries)
        val order = if (state.shuffle) insertInto(state.order) else entries
        return state.copy(entries = entries, order = order, revision = state.revision + 1)
    }

    fun remove(state: QueueState, id: String, expectedRevision: Long): QueueState {
        checkRevision(state, expectedRevision)
        if (id !in state.entries) throw QueueException("QUEUE_ENTRY_NOT_FOUND")
        return state.copy(entries = state.entries - id, order = state.order - id, revision = state.revision + 1)
    }

    /** `beforeId == null` moves to the end. Disabled while shuffled. */
    fun move(state: QueueState, id: String, beforeId: String?, expectedRevision: Long): QueueState {
        checkRevision(state, expectedRevision)
        if (state.shuffle) throw QueueException("REORDER_WHILE_SHUFFLED")
        if (id !in state.entries || (beforeId != null && beforeId !in state.entries)) {
            throw QueueException("QUEUE_ENTRY_NOT_FOUND")
        }
        if (id == beforeId) return state
        val rest = state.entries - id
        val at = if (beforeId == null) rest.size else rest.indexOf(beforeId)
        val entries = rest.subList(0, at) + id + rest.subList(at, rest.size)
        return state.copy(entries = entries, order = entries, revision = state.revision + 1)
    }

    /** Enabling keeps the current entry first and shuffles the rest. */
    fun setShuffle(state: QueueState, enabled: Boolean, currentId: String?, random: Random = Random): QueueState {
        if (enabled == state.shuffle) return state
        val order = if (enabled) shuffledFrom(state.entries, currentId, random) else state.entries
        return state.copy(shuffle = enabled, order = order, revision = state.revision + 1)
    }

    private fun shuffledFrom(ids: List<String>, first: String?, random: Random): List<String> {
        if (first == null || first !in ids) return ids.shuffled(random)
        return listOf(first) + (ids - first).shuffled(random)
    }

    private fun checkRevision(state: QueueState, expected: Long) {
        if (state.revision != expected) throw QueueException("STALE_QUEUE")
    }

    private fun validate(existing: List<String>, added: List<String>) {
        if (existing.size + added.size > MAX_ENTRIES) throw QueueException("QUEUE_TOO_LARGE")
        val all = HashSet(existing)
        if (added.any { !all.add(it) }) throw QueueException("DUPLICATE_ENTRY_ID")
    }
}
