package dev.cea.musicplayer.core

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import kotlin.random.Random

class QueueModelTest {
    private val queue = QueueModel.replace(QueueState(), listOf("a", "b", "c", "d"), "a")
    private fun code(block: () -> Unit) = assertThrows(QueueException::class.java) { block() }.code

    @Test fun insertAfterCurrentAndAppend() {
        val next = QueueModel.insert(queue, listOf("x"), "b", queue.revision)
        assertEquals(listOf("a", "b", "x", "c", "d"), next.entries)
        assertEquals("y", QueueModel.insert(next, listOf("y"), null, next.revision).entries.last())
    }

    @Test fun staleRevisionAndUnknownEntriesAreRejected() {
        assertEquals("STALE_QUEUE", code { QueueModel.remove(queue, "a", queue.revision - 1) })
        assertEquals("QUEUE_ENTRY_NOT_FOUND", code { QueueModel.remove(queue, "z", queue.revision) })
        assertEquals("DUPLICATE_ENTRY_ID", code { QueueModel.insert(queue, listOf("a"), null, queue.revision) })
        val tooMany = List(QueueModel.MAX_ENTRIES + 1) { "e$it" }
        assertEquals("QUEUE_TOO_LARGE", code { QueueModel.replace(queue, tooMany, null) })
    }

    @Test fun move() {
        assertEquals(listOf("c", "a", "b", "d"), QueueModel.move(queue, "c", "a", queue.revision).entries)
        assertEquals(listOf("b", "c", "d", "a"), QueueModel.move(queue, "a", null, queue.revision).entries)
    }

    @Test fun shuffleKeepsCurrentFirstAndRestoresCanonicalOrder() {
        val on = QueueModel.setShuffle(queue, true, "c", Random(1))
        assertEquals("c", on.order.first())
        assertEquals(queue.entries, on.entries)
        assertEquals(queue.entries.toSet(), on.order.toSet())
        assertEquals("REORDER_WHILE_SHUFFLED", code { QueueModel.move(on, "a", null, on.revision) })
        assertEquals(queue.entries, QueueModel.setShuffle(on, false, "c").order)
    }

    @Test fun playNextWhileShuffledFollowsTheCurrentEntryInBothOrders() {
        val on = QueueModel.setShuffle(queue, true, "c", Random(1))
        val next = QueueModel.insert(on, listOf("x"), "c", on.revision)
        assertEquals("x", next.order[1])
        assertEquals(next.entries.indexOf("c") + 1, next.entries.indexOf("x"))
        assertArrayEquals(next.order.map { next.entries.indexOf(it) }.toIntArray(), next.orderIndices())
    }
}
