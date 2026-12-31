package com.delve.pos.data.db

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

/** Business/staff/category/product/table as JSON, keyed by kind. Small, read whole, decoded in the repository. */
@Entity(tableName = "entity", primaryKeys = ["kind", "id"])
data class EntityRow(val kind: String, val id: String, val json: String)

/** Orders are stored as JSON plus the columns we query/filter on. */
@Entity(tableName = "orders", indices = [Index("status"), Index("createdAt")])
data class OrderRow(
    @PrimaryKey val id: String,
    val status: String,
    val createdAt: Long,
    /** closedAt, or updatedAt for orders without one: used for "closed today". */
    val closedAt: Long,
    /** `updatedAt` of the last *server* version (0 = local only). */
    val serverUpdatedAt: Long,
    val json: String,
)

@Entity(tableName = "outbox")
data class OutboxRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val method: String,
    val path: String,
    val body: String,
    val createdAt: Long,
    val orderId: String?,
    val op: String,
    val conflictMeansDone: Boolean,
    val state: String,
    val attempts: Int,
    val lastError: String?,
)

@Entity(tableName = "sync_state")
data class SyncStateRow(@PrimaryKey val id: Int = 0, val seq: Long)

data class OutboxCounts(val pending: Int, val failed: Int)

@Dao
interface PosDao {
    // entities
    @Query("SELECT json FROM entity WHERE kind = :kind")
    fun observeEntities(kind: String): Flow<List<String>>

    @Query("SELECT json FROM entity WHERE kind = :kind")
    suspend fun entities(kind: String): List<String>

    @Query("SELECT json FROM entity WHERE kind = :kind AND id = :id")
    suspend fun entity(kind: String, id: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun putEntity(row: EntityRow)

    @Query("DELETE FROM entity WHERE kind = :kind AND id = :id")
    suspend fun deleteEntity(kind: String, id: String)

    @Query("DELETE FROM entity")
    suspend fun clearEntities()

    // orders
    @Query("SELECT json FROM orders WHERE status IN (:statuses) ORDER BY createdAt DESC")
    fun observeOrdersByStatus(statuses: List<String>): Flow<List<String>>

    @Query("SELECT json FROM orders WHERE status IN ('paid', 'void') AND closedAt >= :since ORDER BY closedAt DESC")
    fun observeClosedSince(since: Long): Flow<List<String>>

    /** Everything that can still hold unserved items: all non-void orders (open/billing, plus paid today). */
    @Query("SELECT json FROM orders WHERE status != 'void' ORDER BY createdAt")
    fun observeNonVoidOrders(): Flow<List<String>>

    /** For printing: what is still open, and what was closed after [since]. */
    @Query("SELECT json FROM orders WHERE status IN ('open', 'billing') OR closedAt >= :since ORDER BY createdAt")
    suspend fun ordersToPrint(since: Long): List<String>

    @Query("SELECT json FROM orders WHERE id = :id")
    fun observeOrder(id: String): Flow<String?>

    @Query("SELECT * FROM orders WHERE id = :id")
    suspend fun order(id: String): OrderRow?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun putOrder(row: OrderRow)

    @Query("DELETE FROM orders WHERE id = :id")
    suspend fun deleteOrder(id: String)

    @Query("DELETE FROM orders")
    suspend fun clearOrders()

    // outbox
    @Insert
    suspend fun insertOutbox(row: OutboxRow): Long

    @Query("SELECT * FROM outbox WHERE state = 'pending' ORDER BY id LIMIT 1")
    suspend fun nextPending(): OutboxRow?

    @Query("SELECT * FROM outbox WHERE state = 'pending' AND (:orderId IS NULL OR orderId = :orderId) ORDER BY id")
    suspend fun pending(orderId: String?): List<OutboxRow>

    @Query("DELETE FROM outbox WHERE id = :id")
    suspend fun removeOutbox(id: Long)

    @Query("UPDATE outbox SET state = 'failed', lastError = :error WHERE id = :id")
    suspend fun markFailed(id: Long, error: String)

    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE id = :id")
    suspend fun beginAttempt(id: Long)

    @Query("UPDATE outbox SET lastError = :error WHERE id = :id")
    suspend fun recordError(id: Long, error: String)

    @Query("DELETE FROM outbox WHERE state = 'failed'")
    suspend fun discardFailed()

    @Query("DELETE FROM outbox")
    suspend fun clearOutbox()

    @Query("SELECT COALESCE(SUM(state = 'pending'), 0) AS pending, COALESCE(SUM(state = 'failed'), 0) AS failed FROM outbox")
    fun observeOutboxCounts(): Flow<OutboxCounts>

    /** The reason itself before what was only held back because of it. */
    @Query("SELECT lastError FROM outbox WHERE state = 'failed' ORDER BY lastError LIKE '409 earlier:%', id DESC LIMIT 1")
    fun observeLastFailure(): Flow<String?>

    @Query("SELECT COUNT(*) FROM outbox WHERE state = 'pending'")
    suspend fun pendingCount(): Int

    // sync state
    @Query("SELECT seq FROM sync_state WHERE id = 0")
    suspend fun seq(): Long?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun putSeq(row: SyncStateRow)
}

@Database(entities = [EntityRow::class, OrderRow::class, OutboxRow::class, SyncStateRow::class], version = 1, exportSchema = true)
abstract class PosDatabase : RoomDatabase() {
    abstract fun dao(): PosDao
}
