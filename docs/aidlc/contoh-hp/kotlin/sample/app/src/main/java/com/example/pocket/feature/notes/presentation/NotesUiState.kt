package com.example.pocket.feature.notes.presentation

import com.example.pocket.feature.notes.domain.model.Note

sealed interface NotesUiState {
    data object Loading : NotesUiState

    data class Ready(
        val notes: List<Note>,
    ) : NotesUiState
}
