// Broken on purpose: only a ViewModel uses a repository, a screen gets the state.
package com.example.pocket.feature.notes.presentation

import com.example.pocket.feature.notes.domain.repository.NoteRepository

fun screenUsesRepository(notes: NoteRepository) = notes.observeNotes()
