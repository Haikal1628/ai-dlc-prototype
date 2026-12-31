package com.example.pocket.feature.notes.data.repository

import android.database.sqlite.SQLiteFullException
import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.pocket.core.database.AppDatabase
import com.example.pocket.core.database.NoteDao
import com.example.pocket.core.database.NoteEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment

/** Against a real database in memory: this is where a wrong query shows. */
@RunWith(AndroidJUnit4::class)
class NoteRepositoryImplTest {
    private val database = Room.inMemoryDatabaseBuilder(RuntimeEnvironment.getApplication(), AppDatabase::class.java).build()
    private val repository = NoteRepositoryImpl(database.noteDao())

    private suspend fun notes() = repository.observeNotes().first().getOrThrow()

    @After
    fun close() = database.close()

    @Test
    fun givesTheNewestFirstAndForgetsWhatIsDeleted() = runTest {
        repository.add("First")
        repository.add("Second")
        assertEquals(listOf("Second", "First"), notes().map { it.text })

        repository.delete(notes().first().id)
        assertEquals(listOf("First"), notes().map { it.text })
    }

    @Test
    fun aStoreThatFailsIsAnAnswerAndNoCrash() = runTest {
        val repository = NoteRepositoryImpl(
            object : NoteDao {
                override fun observeAll(): Flow<List<NoteEntity>> = flow { throw SQLiteFullException("full") }

                override suspend fun insert(note: NoteEntity): Unit = throw SQLiteFullException("full")

                override suspend fun delete(id: Long): Unit = throw SQLiteFullException("full")
            },
        )
        assertTrue(repository.observeNotes().first().isFailure)
        assertTrue(repository.add("First").isFailure)
        assertTrue(repository.delete(1).isFailure)
    }
}
