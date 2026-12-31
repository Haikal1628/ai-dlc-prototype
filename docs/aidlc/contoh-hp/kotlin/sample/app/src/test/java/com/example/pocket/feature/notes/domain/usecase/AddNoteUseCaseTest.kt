package com.example.pocket.feature.notes.domain.usecase

import com.example.pocket.feature.notes.FakeNoteRepository
import com.example.pocket.feature.notes.domain.model.LONGEST_NOTE
import com.example.pocket.feature.notes.domain.model.NoteProblem
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AddNoteUseCaseTest {
    private val repository = FakeNoteRepository()
    private val addNote = AddNoteUseCase(repository)

    @Test
    fun savesTheTextWithoutTheSpacesAroundIt() = runTest {
        assertNull(addNote("  Buy milk "))
        assertEquals(listOf("Buy milk"), repository.notes.value.map { it.text })
    }

    @Test
    fun savesNoEmptyAndNoTooLongNote() = runTest {
        assertEquals(NoteProblem.EMPTY, addNote("   "))
        assertEquals(NoteProblem.TOO_LONG, addNote("x".repeat(LONGEST_NOTE + 1)))
        assertNull(addNote("x".repeat(LONGEST_NOTE)))
        assertEquals(1, repository.notes.value.size)
    }

    @Test
    fun saysWhenThePhoneDidNotKeepIt() = runTest {
        repository.broken = true
        assertEquals(NoteProblem.NOT_KEPT, addNote("Buy milk"))
    }
}
