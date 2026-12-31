// Broken on purpose: `as` gives a class another name, not another place.
package com.example.pocket.feature.notes.presentation

import com.example.pocket.feature.notes.data.repository.NoteRepositoryImpl as Notes

fun importWithAnotherName(notes: Notes) = notes.observeNotes()
