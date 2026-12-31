package com.example.pocket.feature.notes.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import com.example.pocket.feature.notes.domain.usecase.AddNoteUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class NotesViewModel @Inject constructor(
    private val notes: NoteRepository,
    private val addNote: AddNoteUseCase,
) : ViewModel() {
    val uiState: StateFlow<NotesUiState> =
        notes
            .observeNotes()
            .map { NotesUiState.Ready(it) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), NotesUiState.Loading)

    fun add(text: String) {
        viewModelScope.launch { addNote(text) }
    }

    fun delete(id: Long) {
        viewModelScope.launch { notes.delete(id) }
    }
}
