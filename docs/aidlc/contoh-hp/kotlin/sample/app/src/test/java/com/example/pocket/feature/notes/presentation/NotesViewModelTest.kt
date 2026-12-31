package com.example.pocket.feature.notes.presentation

import com.example.pocket.MainDispatcherRule
import com.example.pocket.feature.notes.FakeNoteRepository
import com.example.pocket.feature.notes.domain.usecase.AddNoteUseCase
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class NotesViewModelTest {
    @get:Rule
    val mainDispatcher = MainDispatcherRule()

    private val repository = FakeNoteRepository()
    private var saved = 0

    private suspend fun NotesViewModel.ready(fits: (NotesUiState.Ready) -> Boolean) =
        uiState.first { it is NotesUiState.Ready && fits(it) } as NotesUiState.Ready

    @Test
    fun showsWhatIsAddedAndDropsWhatIsDeleted() = runTest {
        val viewModel = NotesViewModel(repository, AddNoteUseCase(repository))

        viewModel.add("Buy milk") { saved++ }
        val note = viewModel.ready { it.notes.isNotEmpty() }.notes.single()
        assertEquals("Buy milk", note.text)
        assertEquals(1, saved)

        viewModel.delete(note.id)
        assertEquals(NotesUiState.Ready(emptyList()), viewModel.ready { it.notes.isEmpty() })
    }

    @Test
    fun aNoteThatWasNotKeptIsToldAndItsTextStays() = runTest {
        val viewModel = NotesViewModel(repository, AddNoteUseCase(repository))

        repository.broken = true
        viewModel.add("Buy milk") { saved++ }
        assertEquals(NotesUiState.Ready(emptyList(), changeFailed = true), viewModel.ready { it.changeFailed })
        assertEquals(0, saved)
    }

    @Test
    fun saysThatReadingFailedAndReadsOnTheNextTry() = runTest {
        repository.broken = true
        val viewModel = NotesViewModel(repository, AddNoteUseCase(repository))
        assertEquals(NotesUiState.Failed, viewModel.uiState.first { it != NotesUiState.Loading })

        repository.broken = false
        viewModel.load()
        assertEquals(NotesUiState.Ready(emptyList()), viewModel.ready { true })
    }
}
