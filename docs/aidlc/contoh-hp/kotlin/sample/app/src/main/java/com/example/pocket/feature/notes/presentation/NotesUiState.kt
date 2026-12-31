package com.example.pocket.feature.notes.presentation

import com.example.pocket.feature.notes.domain.model.Note

sealed interface NotesUiState {
    data object Loading : NotesUiState

    data object Failed : NotesUiState

    /** `changeFailed`: the phone could not keep the last note or the last deletion. */
    data class Ready(
        val notes: List<Note>,
        val changeFailed: Boolean = false,
    ) : NotesUiState
}
