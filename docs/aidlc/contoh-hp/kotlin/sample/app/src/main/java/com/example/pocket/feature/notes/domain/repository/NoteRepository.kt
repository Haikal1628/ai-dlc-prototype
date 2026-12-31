package com.example.pocket.feature.notes.domain.repository

import com.example.pocket.feature.notes.domain.model.Note
import kotlinx.coroutines.flow.Flow

interface NoteRepository {
    /** The newest first. A failure when the phone cannot read them; it is the last one then. */
    fun observeNotes(): Flow<Result<List<Note>>>

    suspend fun add(text: String): Result<Unit>

    suspend fun delete(id: Long): Result<Unit>
}
