package com.delve.pos.print

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

/** One piece of paper waiting for a printer. Kept in a file, so a slip survives a restart. Apart from the sales database on purpose. */
@Entity(tableName = "job")
data class PrintJob(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    /** Whose paper it is: it only prints, and only shows, while this business is signed in. */
    val businessId: String,
    val role: String, val title: String,
    /** JSON of the [Line]s. */
    val lines: String,
    val columns: Int, val createdAt: Long,
    /** Something reached the printer in an attempt that then broke off: the next copy says so. */
    val maybePrinted: Boolean = false,
    val attempts: Int = 0, val error: String? = null,
)

/** What was already planned: item id -> quantity and note at that time; receipt id. */
@Entity(tableName = "seen")
data class SeenRow(@PrimaryKey val key: String, val value: String, val at: Long)

@Dao
interface PrintDao {
    @Query("SELECT * FROM job ORDER BY id") fun observeJobs(): Flow<List<PrintJob>>
    @Query("SELECT * FROM job ORDER BY id") suspend fun jobs(): List<PrintJob>
    @Insert suspend fun insert(job: PrintJob): Long
    @Query("DELETE FROM job WHERE id = :id") suspend fun remove(id: Long)
    /** 0: it was removed meanwhile. */
    @Query("UPDATE job SET maybePrinted = 1 WHERE id = :id") suspend fun begun(id: Long): Int
    @Query("UPDATE job SET attempts = attempts + 1, error = :error WHERE id = :id") suspend fun failed(id: Long, error: String)
    @Query("SELECT * FROM seen") suspend fun seen(): List<SeenRow>
    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun mark(rows: List<SeenRow>)
    /** Only what is not known yet. */
    @Insert(onConflict = OnConflictStrategy.IGNORE) suspend fun note(rows: List<SeenRow>)
    @Query("DELETE FROM seen WHERE at < :before") suspend fun forget(before: Long)

    /** Both or neither: a crash can neither lose a slip nor plan it twice. */
    @Transaction
    suspend fun plan(marks: List<SeenRow>, job: PrintJob?) { mark(marks); if (job != null) insert(job) }
}

@Database(entities = [PrintJob::class, SeenRow::class], version = 1, exportSchema = true)
abstract class PrintDatabase : RoomDatabase() { abstract fun dao(): PrintDao }
