package com.example.pocket.feature.quote.presentation

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.pocket.R
import com.example.pocket.feature.quote.domain.model.Quote
import com.example.pocket.ui.components.ScreenMessage
import com.example.pocket.ui.theme.PocketTheme
import com.example.pocket.ui.theme.Spacing

@Composable
fun QuoteScreen(
    modifier: Modifier = Modifier,
    viewModel: QuoteViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    QuoteContent(state = state, onLoad = viewModel::load, modifier = modifier)
}

@Composable
fun QuoteContent(
    state: QuoteUiState,
    onLoad: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = Spacing.medium),
    ) {
        Text(
            text = stringResource(R.string.quote_title),
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.padding(vertical = Spacing.medium).semantics { heading() },
        )
        when (state) {
            QuoteUiState.Loading -> ScreenMessage(stringResource(R.string.quote_loading))
            QuoteUiState.Failed -> {
                ScreenMessage(stringResource(R.string.quote_failed))
                Button(onClick = onLoad) { Text(stringResource(R.string.quote_retry)) }
            }
            is QuoteUiState.Ready -> {
                Text(state.quote.text, style = MaterialTheme.typography.titleLarge)
                Text(
                    text = state.quote.author,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(vertical = Spacing.small),
                )
                Button(onClick = onLoad) { Text(stringResource(R.string.quote_next)) }
            }
        }
    }
}

@PreviewLightDark
@Composable
private fun QuotePreview() {
    PocketTheme {
        QuoteContent(QuoteUiState.Ready(Quote("Less, but better.", "Dieter Rams")), onLoad = {})
    }
}
