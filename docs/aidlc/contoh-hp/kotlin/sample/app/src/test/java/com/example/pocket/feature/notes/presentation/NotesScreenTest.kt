package com.example.pocket.feature.notes.presentation

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.ui.theme.PocketTheme
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NotesScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val added = mutableListOf<String>()
    private var kept = false
    private var loads = 0

    private fun add(
        text: String,
        onSaved: () -> Unit,
    ) {
        added += text
        if (kept) onSaved()
    }

    private fun show(
        state: NotesUiState,
        dark: Boolean = false,
    ) = compose.setContent {
        PocketTheme(darkTheme = dark) { NotesContent(state, onAdd = ::add, onDelete = {}, onLoad = { loads++ }) }
    }

    @Test
    fun savesOnlyWhenThereIsAText() {
        show(NotesUiState.Ready(emptyList()))
        compose.onNodeWithText("No notes yet. Write the first one above.").assertIsDisplayed()
        compose.onNodeWithText("Save note").assertIsNotEnabled()

        compose.onNodeWithText("New note").performTextInput("Buy milk")
        compose.onNodeWithText("Save note").assertIsEnabled().performClick()
        assertEquals(listOf("Buy milk"), added)

        // The phone did not keep it: the text is still there. Kept, it goes.
        compose.onNodeWithText("Buy milk").assertIsDisplayed()
        kept = true
        compose.onNodeWithText("Save note").performClick()
        compose.onNodeWithText("Buy milk").assertDoesNotExist()
    }

    @Test
    fun aFailureIsSaidAndOffersAnotherTry() {
        show(NotesUiState.Failed)
        compose.onNodeWithText("Try again").performClick()
        assertEquals(1, loads)
    }

    @Test
    fun aDeleteButtonSaysWhichNote() {
        show(NotesUiState.Ready(someNotes))
        compose.onNodeWithContentDescription("Delete Buy milk").assertIsDisplayed()
    }

    @Test
    fun looksLikeThisInLight() {
        show(NotesUiState.Ready(someNotes))
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/notes-light.png")
    }

    @Test
    fun looksLikeThisInDark() {
        show(NotesUiState.Ready(someNotes), dark = true)
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/notes-dark.png")
    }

    private val someNotes = listOf(Note(2, "Call the plumber about the tap in the kitchen"), Note(1, "Buy milk"))
}
