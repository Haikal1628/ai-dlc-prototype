package com.example.pocket.feature.notes.data.mapper

import com.example.pocket.core.database.NoteEntity
import com.example.pocket.feature.notes.domain.model.Note

fun NoteEntity.toNote() = Note(id = id, text = text)
