package com.example.pocket.feature.quote.presentation

import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.pocket.feature.quote.domain.model.Quote
import com.example.pocket.ui.theme.PocketTheme
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class QuoteScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private var loads = 0

    private fun show(
        state: QuoteUiState,
        dark: Boolean = false,
    ) = compose.setContent {
        PocketTheme(darkTheme = dark) { QuoteContent(state, onLoad = { loads++ }) }
    }

    @Test
    fun aFailureOffersAnotherTry() {
        show(QuoteUiState.Failed)
        compose.onNodeWithText("Try again").performClick()
        assertEquals(1, loads)
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/quote-failed-light.png")
    }

    @Test
    fun looksLikeThisInDark() {
        show(QuoteUiState.Ready(Quote("Less, but better.", "Dieter Rams")), dark = true)
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/quote-dark.png")
    }
}
