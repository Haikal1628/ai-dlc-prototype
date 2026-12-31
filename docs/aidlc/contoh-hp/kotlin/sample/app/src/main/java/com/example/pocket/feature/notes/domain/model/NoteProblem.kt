package com.example.pocket.feature.notes.domain.model

const val LONGEST_NOTE = 280

/** Why a text cannot be saved as a note. */
enum class NoteProblem { EMPTY, TOO_LONG }

fun noteProblem(text: String): NoteProblem? =
    when {
        text.isBlank() -> NoteProblem.EMPTY
        text.trim().length > LONGEST_NOTE -> NoteProblem.TOO_LONG
        else -> null
    }
