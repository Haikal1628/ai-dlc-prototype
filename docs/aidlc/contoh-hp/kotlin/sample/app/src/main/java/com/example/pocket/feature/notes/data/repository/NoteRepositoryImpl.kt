package com.example.pocket.feature.notes.data.repository

import android.database.SQLException
import com.example.pocket.core.database.NoteDao
import com.example.pocket.core.database.NoteEntity
import com.example.pocket.core.database.databaseResult
import com.example.pocket.feature.notes.data.mapper.toNote
import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import javax.inject.Inject

class NoteRepositoryImpl @Inject constructor(
    private val dao: NoteDao,
) : NoteRepository {
    override fun observeNotes(): Flow<Result<List<Note>>> =
        dao
            .observeAll()
            .map { rows -> Result.success(rows.map { it.toNote() }) }
            .catch { e -> if (e is SQLException) emit(Result.failure(e)) else throw e }

    override suspend fun add(text: String) = databaseResult { dao.insert(NoteEntity(text = text)) }

    override suspend fun delete(id: Long) = databaseResult { dao.delete(id) }
}
