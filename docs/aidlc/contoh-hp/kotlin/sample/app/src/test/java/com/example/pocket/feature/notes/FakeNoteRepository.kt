package com.example.pocket.feature.notes

import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import java.io.IOException

class FakeNoteRepository : NoteRepository {
    val notes = MutableStateFlow(emptyList<Note>())
    private var lastId = 0L

    /** When this is set, the store of the phone does not work. */
    var broken = false

    override fun observeNotes(): Flow<Result<List<Note>>> =
        if (broken) flowOf(Result.failure(IOException("no store"))) else notes.map { Result.success(it) }

    override suspend fun add(text: String) = change { listOf(Note(++lastId, text)) + it }

    override suspend fun delete(id: Long) = change { all -> all.filterNot { it.id == id } }

    private fun change(how: (List<Note>) -> List<Note>): Result<Unit> {
        if (broken) return Result.failure(IOException("no store"))
        notes.update(how)
        return Result.success(Unit)
    }
}
