package com.example.pocket.feature.quote.data.repository

import com.example.pocket.core.network.apiResult
import com.example.pocket.feature.quote.data.mapper.toQuote
import com.example.pocket.feature.quote.data.remote.QuoteApi
import com.example.pocket.feature.quote.domain.model.Quote
import com.example.pocket.feature.quote.domain.repository.QuoteRepository
import javax.inject.Inject

class QuoteRepositoryImpl @Inject constructor(
    private val api: QuoteApi,
) : QuoteRepository {
    override suspend fun getQuote(): Result<Quote> = apiResult { api.getQuote().toQuote() }
}
