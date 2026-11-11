package com.delve.pos.data.sync

import com.delve.pos.domain.Business
import com.delve.pos.domain.Order
import com.delve.pos.domain.PaymentMethod
import com.delve.pos.domain.PosJson
import com.delve.pos.domain.Product

enum class OutboxState { Pending, Failed }

/** A queued mutation. [method]/[path]/[body] is what is sent; [op] (JSON of [Op]) is what is re-applied locally. */
data class OutboxEntry(
    val id: Long = 0,
    val method: String,
    val path: String,
    val body: String,
    val createdAt: Long,
    val orderId: String?,
    val op: String,
    val conflictMeansDone: Boolean,
    val state: OutboxState = OutboxState.Pending,
    val attempts: Int = 0,
    val lastError: String? = null,
)

/** What the outbox flusher needs. In tests this is an in-memory fake. */
interface OutboxStore {
    /** Oldest entry in state Pending (ids are monotonically increasing = enqueue order). */
    suspend fun nextPending(): OutboxEntry?
    suspend fun remove(id: Long)
    suspend fun markFailed(id: Long, error: String)
    /** Called before each send: counts the attempt even if the process dies before the response arrives. */
    suspend fun beginAttempt(id: Long)
    suspend fun recordError(id: Long, error: String)
}

data class StoredOrder(val order: Order, val serverUpdatedAt: Long)

/**
 * Persistence used by the sync logic and the commands. Implemented by Room (RoomLocalStore) and by an in-memory
 * fake in the JVM tests. Orders are stored with the `updatedAt` of the last server version ([StoredOrder.serverUpdatedAt])
 * so an older response/event can never overwrite a newer one.
 */
interface LocalStore : OutboxStore {
    suspend fun <T> tx(block: suspend () -> T): T

    /** Last applied server seq, or [NO_SEQ] if there is no snapshot yet (the server's own seq can legitimately be 0). */
    suspend fun seq(): Long
    suspend fun setSeq(seq: Long)

    suspend fun getOrder(id: String): StoredOrder?
    suspend fun putOrder(order: Order, serverUpdatedAt: Long)
    suspend fun deleteOrder(id: String)

    /** Non-order entities (business, staff, category, product, table) as JSON, keyed by (kind, id). */
    suspend fun putEntity(kind: String, id: String, json: String)
    suspend fun getEntity(kind: String, id: String): String?
    suspend fun deleteEntity(kind: String, id: String)
    suspend fun entities(kind: String): List<String>

    /** Deletes all synced data (orders + entities). Keeps seq and outbox. */
    suspend fun clearData()

    suspend fun enqueue(entry: OutboxEntry): Long
    /** Pending (not failed) entries in order, optionally only for one order. */
    suspend fun pendingEntries(orderId: String? = null): List<OutboxEntry>
}

const val NO_SEQ = -1L
const val DEFAULT_VAT_PERCENT = 18

suspend fun LocalStore.vatRate(): Int =
    entities(EntityKind.Business).firstOrNull()
        ?.let { runCatching { PosJson.decodeFromString(Business.serializer(), it).vatRatePercent }.getOrNull() }
        ?: DEFAULT_VAT_PERCENT

/** Enabled payment channels of the business (all when unknown, e.g. before the first snapshot). */
suspend fun LocalStore.enabledMethods(): List<PaymentMethod> =
    entities(EntityKind.Business).firstOrNull()
        ?.let { runCatching { PosJson.decodeFromString(Business.serializer(), it).enabledMethods }.getOrNull() }
        ?: PaymentMethod.entries

suspend fun LocalStore.product(id: String): Product? =
    getEntity(EntityKind.Product, id)?.let { runCatching { PosJson.decodeFromString(Product.serializer(), it) }.getOrNull() }

/** Products that skip the kitchen (needsPrep = false): their items go straight to "served" when sent. */
suspend fun LocalStore.skipKitchenProductIds(): Set<String> =
    entities(EntityKind.Product).mapNotNull { runCatching { PosJson.decodeFromString(Product.serializer(), it) }.getOrNull() }
        .filter { !it.needsPrep }.map { it.id }.toSet()
