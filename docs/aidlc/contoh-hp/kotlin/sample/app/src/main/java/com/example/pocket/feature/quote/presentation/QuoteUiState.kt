package com.example.pocket.feature.quote.presentation

import com.example.pocket.feature.quote.domain.model.Quote

sealed interface QuoteUiState {
    data object Loading : QuoteUiState

    data object Failed : QuoteUiState

    data class Ready(
        val quote: Quote,
    ) : QuoteUiState
}
