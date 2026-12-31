package com.example.pocket.feature.quote.data.remote

import retrofit2.http.GET

interface QuoteApi {
    @GET("quote.json")
    suspend fun getQuote(): QuoteDto
}
