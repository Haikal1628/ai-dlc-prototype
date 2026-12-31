package com.example.pocket.feature.notes

import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

class FakeNoteRepository : NoteRepository {
    val notes = MutableStateFlow(emptyList<Note>())
    private var lastId = 0L

    override fun observeNotes(): Flow<List<Note>> = notes

    override suspend fun add(text: String) = notes.update { listOf(Note(++lastId, text)) + it }

    override suspend fun delete(id: Long) = notes.update { all -> all.filterNot { it.id == id } }
}
