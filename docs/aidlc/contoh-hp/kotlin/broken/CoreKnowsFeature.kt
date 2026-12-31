// Broken on purpose: what all features share knows none of them.
package com.example.pocket.core.database

import com.example.pocket.feature.notes.domain.model.Note

fun Note.coreKnowsFeature() = NoteEntity(id, text)
