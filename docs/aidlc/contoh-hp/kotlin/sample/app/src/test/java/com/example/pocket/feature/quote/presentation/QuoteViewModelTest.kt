package com.example.pocket.feature.quote.presentation

import com.example.pocket.MainDispatcherRule
import com.example.pocket.feature.quote.domain.model.Quote
import com.example.pocket.feature.quote.domain.repository.QuoteRepository
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import java.io.IOException

class QuoteViewModelTest {
    @get:Rule
    val mainDispatcher = MainDispatcherRule()

    private val quote = Quote("Less, but better.", "Dieter Rams")
    private var answer: Result<Quote> = Result.failure(IOException("no connection"))

    @Test
    fun saysThatItFailedAndShowsTheQuoteOnTheNextTry() {
        val viewModel = QuoteViewModel(
            object : QuoteRepository {
                override suspend fun getQuote() = answer
            },
        )
        assertEquals(QuoteUiState.Failed, viewModel.uiState.value)

        answer = Result.success(quote)
        viewModel.load()
        assertEquals(QuoteUiState.Ready(quote), viewModel.uiState.value)
    }
}
