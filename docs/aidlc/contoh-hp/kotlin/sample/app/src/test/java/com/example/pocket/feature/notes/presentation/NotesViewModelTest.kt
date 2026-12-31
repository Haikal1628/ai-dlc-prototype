package com.example.pocket.feature.notes.presentation

import com.example.pocket.MainDispatcherRule
import com.example.pocket.feature.notes.FakeNoteRepository
import com.example.pocket.feature.notes.domain.usecase.AddNoteUseCase
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class NotesViewModelTest {
    @get:Rule
    val mainDispatcher = MainDispatcherRule()

    private val repository = FakeNoteRepository()

    @Test
    fun showsWhatIsAddedAndDropsWhatIsDeleted() = runTest {
        val viewModel = NotesViewModel(repository, AddNoteUseCase(repository))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }

        viewModel.add("Buy milk")
        val added = viewModel.uiState.first { it is NotesUiState.Ready && it.notes.isNotEmpty() } as NotesUiState.Ready
        assertEquals("Buy milk", added.notes.single().text)

        viewModel.delete(added.notes.single().id)
        assertEquals(NotesUiState.Ready(emptyList()), viewModel.uiState.first { it is NotesUiState.Ready && it.notes.isEmpty() })
    }
}
