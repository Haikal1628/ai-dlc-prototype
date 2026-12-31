package com.example.pocket.feature.notes.domain.repository

import com.example.pocket.feature.notes.domain.model.Note
import kotlinx.coroutines.flow.Flow

interface NoteRepository {
    /** The newest first. */
    fun observeNotes(): Flow<List<Note>>

    suspend fun add(text: String)

    suspend fun delete(id: Long)
}
