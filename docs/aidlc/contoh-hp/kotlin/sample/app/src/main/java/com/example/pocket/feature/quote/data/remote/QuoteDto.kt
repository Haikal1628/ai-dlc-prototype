package com.example.pocket.feature.quote.data.remote

import kotlinx.serialization.Serializable

@Serializable
data class QuoteDto(
    val text: String,
    val author: String? = null,
)
