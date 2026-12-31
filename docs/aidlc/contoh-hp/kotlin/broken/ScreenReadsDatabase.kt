// Broken on purpose: a screen gets its data from its ViewModel, never from the database.
package com.example.pocket.feature.notes.presentation

import androidx.compose.runtime.Composable
import com.example.pocket.core.database.NoteDao

@Composable
fun ScreenReadsDatabase(notes: NoteDao) = notes.observeAll()
