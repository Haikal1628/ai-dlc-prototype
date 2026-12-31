package com.example.pocket.feature.notes.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.pocket.feature.notes.domain.model.NoteProblem
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import com.example.pocket.feature.notes.domain.usecase.AddNoteUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class NotesViewModel @Inject constructor(
    private val notes: NoteRepository,
    private val addNote: AddNoteUseCase,
) : ViewModel() {
    private val state = MutableStateFlow<NotesUiState>(NotesUiState.Loading)
    val uiState: StateFlow<NotesUiState> = state.asStateFlow()

    private var loading: Job? = null

    init {
        load()
    }

    fun load() {
        loading?.cancel()
        state.value = NotesUiState.Loading
        loading =
            viewModelScope.launch {
                notes.observeNotes().collect { answer ->
                    state.value = answer.fold({ NotesUiState.Ready(it) }, { NotesUiState.Failed })
                }
            }
    }

    /** `onSaved` is called once the phone has kept the note: until then the text stays where it was typed. */
    fun add(
        text: String,
        onSaved: () -> Unit,
    ) {
        viewModelScope.launch {
            val problem = addNote(text)
            if (problem == null) onSaved()
            tell(changeFailed = problem == NoteProblem.NOT_KEPT)
        }
    }

    fun delete(id: Long) {
        viewModelScope.launch { tell(changeFailed = notes.delete(id).isFailure) }
    }

    private fun tell(changeFailed: Boolean) =
        state.update { if (it is NotesUiState.Ready) it.copy(changeFailed = changeFailed) else it }
}
