package com.example.pocket.feature.notes.domain.usecase

import com.example.pocket.feature.notes.domain.model.NoteProblem
import com.example.pocket.feature.notes.domain.model.noteProblem
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import javax.inject.Inject

class AddNoteUseCase @Inject constructor(
    private val notes: NoteRepository,
) {
    /** Saves the text without the spaces around it, or saves nothing and says why. */
    suspend operator fun invoke(text: String): NoteProblem? {
        val problem = noteProblem(text)
        return when {
            problem != null -> problem
            notes.add(text.trim()).isFailure -> NoteProblem.NOT_KEPT
            else -> null
        }
    }
}
