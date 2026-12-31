package com.example.pocket.feature.quote.data.mapper

import com.example.pocket.feature.quote.data.remote.QuoteDto
import com.example.pocket.feature.quote.domain.model.Quote

fun QuoteDto.toQuote() = Quote(text = text, author = author.orEmpty())
