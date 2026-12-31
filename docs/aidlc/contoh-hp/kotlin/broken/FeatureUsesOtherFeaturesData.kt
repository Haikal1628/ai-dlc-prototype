// Broken on purpose: another feature's data is as closed as the rest of it.
package com.example.pocket.feature.quote.data.repository

import com.example.pocket.feature.notes.data.mapper.toNote

val featureUsesOtherFeaturesData = com.example.pocket.core.database.NoteEntity(text = "Buy milk").toNote()
