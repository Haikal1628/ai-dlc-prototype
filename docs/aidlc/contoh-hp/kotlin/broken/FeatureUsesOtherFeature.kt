// Broken on purpose: a feature never reaches into another one, also not by its full name without an import.
package com.example.pocket.feature.quote.presentation

fun featureUsesOtherFeature(note: com.example.pocket.feature.notes.domain.model.Note) = note.text
