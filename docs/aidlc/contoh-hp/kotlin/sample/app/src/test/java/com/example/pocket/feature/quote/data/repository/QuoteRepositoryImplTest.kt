package com.example.pocket.feature.quote.data.repository

import com.example.pocket.feature.quote.data.remote.QuoteApi
import com.example.pocket.feature.quote.data.remote.QuoteDto
import com.example.pocket.feature.quote.domain.model.Quote
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException

class QuoteRepositoryImplTest {
    private fun repository(answer: () -> QuoteDto) =
        QuoteRepositoryImpl(
            object : QuoteApi {
                override suspend fun getQuote() = answer()
            },
        )

    @Test
    fun aQuoteWithoutAnAuthorIsStillAQuote() = runTest {
        assertEquals(Quote("Less, but better.", ""), repository { QuoteDto("Less, but better.") }.getQuote().getOrThrow())
    }

    @Test
    fun noConnectionIsAFailureAndNoCrash() = runTest {
        assertTrue(repository { throw IOException("no connection") }.getQuote().isFailure)
    }
}
