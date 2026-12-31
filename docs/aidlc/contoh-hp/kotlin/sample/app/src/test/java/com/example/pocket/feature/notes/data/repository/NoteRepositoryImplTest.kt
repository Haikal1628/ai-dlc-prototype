package com.example.pocket.feature.notes.data.repository

import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.pocket.core.database.AppDatabase
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RuntimeEnvironment

/** Against a real database in memory: this is where a wrong query shows. */
@RunWith(AndroidJUnit4::class)
class NoteRepositoryImplTest {
    private val database = Room.inMemoryDatabaseBuilder(RuntimeEnvironment.getApplication(), AppDatabase::class.java).build()
    private val repository = NoteRepositoryImpl(database.noteDao())

    @After
    fun close() = database.close()

    @Test
    fun givesTheNewestFirstAndForgetsWhatIsDeleted() = runTest {
        repository.add("First")
        repository.add("Second")
        assertEquals(listOf("Second", "First"), repository.observeNotes().first().map { it.text })

        repository.delete(repository.observeNotes().first().first().id)
        assertEquals(listOf("First"), repository.observeNotes().first().map { it.text })
    }
}
