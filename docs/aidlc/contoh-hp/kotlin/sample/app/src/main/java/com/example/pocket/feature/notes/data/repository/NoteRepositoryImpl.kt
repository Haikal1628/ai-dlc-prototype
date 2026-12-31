package com.example.pocket.feature.notes.data.repository

import com.example.pocket.core.database.NoteDao
import com.example.pocket.core.database.NoteEntity
import com.example.pocket.feature.notes.data.mapper.toNote
import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import javax.inject.Inject

class NoteRepositoryImpl @Inject constructor(
    private val dao: NoteDao,
) : NoteRepository {
    override fun observeNotes(): Flow<List<Note>> = dao.observeAll().map { rows -> rows.map { it.toNote() } }

    override suspend fun add(text: String) = dao.insert(NoteEntity(text = text))

    override suspend fun delete(id: Long) = dao.delete(id)
}
