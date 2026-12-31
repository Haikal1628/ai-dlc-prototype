package com.example.pocket.feature.quote.domain.repository

import com.example.pocket.feature.quote.domain.model.Quote

interface QuoteRepository {
    suspend fun getQuote(): Result<Quote>
}
