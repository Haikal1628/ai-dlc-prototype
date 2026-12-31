package acceptance

import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.pocket.MainActivity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Uses the whole app as a person does, and knows of its code only where it starts. */
@RunWith(AndroidJUnit4::class)
class Run7AcceptTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun aSavedNoteIsInTheList() {
        compose.onNodeWithText("New note").performTextInput("Buy milk")
        compose.onNodeWithText("Save note").performClick()
        // Kept, the text leaves the field: until then it may stand there and in the list.
        compose.waitUntil(timeoutMillis = 10_000) { count("Delete") == 1 && count("Buy milk") == 1 }
        compose.onNodeWithText("Buy milk").assertExists()
    }

    private fun count(text: String) = compose.onAllNodesWithText(text).fetchSemanticsNodes().size
}
