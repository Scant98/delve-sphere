package com.delve.pos.data.db

import androidx.room.withTransaction
import com.delve.pos.data.sync.LocalStore
import com.delve.pos.data.sync.NO_SEQ
import com.delve.pos.data.sync.OutboxEntry
import com.delve.pos.data.sync.OutboxState
import com.delve.pos.data.sync.StoredOrder
import com.delve.pos.domain.Order
import com.delve.pos.domain.PosJson

class RoomLocalStore(private val db: PosDatabase) : LocalStore {
    private val dao = db.dao()

    override suspend fun <T> tx(block: suspend () -> T): T = db.withTransaction { block() }

    override suspend fun seq(): Long = dao.seq() ?: NO_SEQ
    override suspend fun setSeq(seq: Long) = dao.putSeq(SyncStateRow(0, seq))

    override suspend fun getOrder(id: String): StoredOrder? =
        dao.order(id)?.let { StoredOrder(PosJson.decodeFromString(Order.serializer(), it.json), it.serverUpdatedAt) }

    override suspend fun putOrder(order: Order, serverUpdatedAt: Long) = dao.putOrder(
        OrderRow(
            id = order.id, status = order.status.name.lowercase(), createdAt = order.createdAt,
            closedAt = order.closedAt ?: order.updatedAt.takeIf { order.status.isClosed } ?: 0,
            serverUpdatedAt = serverUpdatedAt, json = PosJson.encodeToString(Order.serializer(), order),
        ),
    )

    override suspend fun deleteOrder(id: String) = dao.deleteOrder(id)

    override suspend fun putEntity(kind: String, id: String, json: String) = dao.putEntity(EntityRow(kind, id, json))
    override suspend fun getEntity(kind: String, id: String): String? = dao.entity(kind, id)
    override suspend fun deleteEntity(kind: String, id: String) = dao.deleteEntity(kind, id)
    override suspend fun entities(kind: String): List<String> = dao.entities(kind)

    override suspend fun clearData() { dao.clearEntities(); dao.clearOrders() }

    override suspend fun enqueue(entry: OutboxEntry): Long = dao.insertOutbox(entry.toRow())
    override suspend fun pendingEntries(orderId: String?): List<OutboxEntry> = dao.pending(orderId).map { it.toEntry() }

    override suspend fun nextPending(): OutboxEntry? = dao.nextPending()?.toEntry()
    override suspend fun remove(id: Long) = dao.removeOutbox(id)
    override suspend fun markFailed(id: Long, error: String) = dao.markFailed(id, error)
    override suspend fun beginAttempt(id: Long) = dao.beginAttempt(id)
    override suspend fun recordError(id: Long, error: String) = dao.recordError(id, error)

    private fun OutboxEntry.toRow() = OutboxRow(
        id, method, path, body, createdAt, orderId, op, conflictMeansDone, state.name.lowercase(), attempts, lastError,
    )

    private fun OutboxRow.toEntry() = OutboxEntry(
        id, method, path, body, createdAt, orderId, op, conflictMeansDone,
        if (state == "failed") OutboxState.Failed else OutboxState.Pending, attempts, lastError,
    )
}
