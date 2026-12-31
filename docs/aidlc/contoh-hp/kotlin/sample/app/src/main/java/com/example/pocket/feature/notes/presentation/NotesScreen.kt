package com.example.pocket.feature.notes.presentation

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.pocket.R
import com.example.pocket.feature.notes.domain.model.LONGEST_NOTE
import com.example.pocket.feature.notes.domain.model.Note
import com.example.pocket.feature.notes.domain.model.NoteProblem
import com.example.pocket.feature.notes.domain.model.noteProblem
import com.example.pocket.ui.components.ScreenMessage
import com.example.pocket.ui.theme.PocketTheme
import com.example.pocket.ui.theme.Spacing

@Composable
fun NotesScreen(
    modifier: Modifier = Modifier,
    viewModel: NotesViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    NotesContent(
        state = state,
        onAdd = viewModel::add,
        onDelete = viewModel::delete,
        onLoad = viewModel::load,
        modifier = modifier,
    )
}

@Composable
fun NotesContent(
    state: NotesUiState,
    onAdd: (text: String, onSaved: () -> Unit) -> Unit,
    onDelete: (Long) -> Unit,
    onLoad: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxSize().padding(horizontal = Spacing.medium)) {
        Text(
            text = stringResource(R.string.notes_title),
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.padding(vertical = Spacing.medium).semantics { heading() },
        )
        NewNote(onAdd)
        when (state) {
            NotesUiState.Loading -> ScreenMessage(stringResource(R.string.notes_loading))
            NotesUiState.Failed -> {
                ScreenMessage(stringResource(R.string.notes_failed))
                Button(onClick = onLoad) { Text(stringResource(R.string.notes_retry)) }
            }
            is NotesUiState.Ready -> {
                if (state.changeFailed) ScreenMessage(stringResource(R.string.notes_not_kept))
                if (state.notes.isEmpty()) {
                    ScreenMessage(stringResource(R.string.notes_empty))
                } else {
                    NoteList(state.notes, onDelete)
                }
            }
        }
    }
}

@Composable
private fun NewNote(onAdd: (text: String, onSaved: () -> Unit) -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val problem = noteProblem(text)
    OutlinedTextField(
        value = text,
        onValueChange = { text = it },
        label = { Text(stringResource(R.string.notes_field)) },
        isError = problem == NoteProblem.TOO_LONG,
        supportingText = {
            if (problem == NoteProblem.TOO_LONG) Text(stringResource(R.string.notes_too_long, LONGEST_NOTE))
        },
        modifier = Modifier.fillMaxWidth(),
    )
    Button(
        onClick = {
            // What was typed goes only once it is kept, and not when the person has typed on meanwhile.
            val typed = text
            onAdd(typed) { if (text == typed) text = "" }
        },
        enabled = problem == null,
        modifier = Modifier.padding(vertical = Spacing.small),
    ) {
        Text(stringResource(R.string.notes_save))
    }
}

@Composable
private fun NoteList(
    notes: List<Note>,
    onDelete: (Long) -> Unit,
) {
    LazyColumn {
        items(notes, key = { it.id }) { note ->
            val deleteThis = stringResource(R.string.notes_delete_this, note.text)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Spacing.small),
                modifier = Modifier.fillMaxWidth().padding(vertical = Spacing.small),
            ) {
                Text(note.text, modifier = Modifier.weight(1f))
                TextButton(onClick = { onDelete(note.id) }) {
                    Text(
                        text = stringResource(R.string.notes_delete),
                        modifier = Modifier.semantics { contentDescription = deleteThis },
                    )
                }
            }
            HorizontalDivider()
        }
    }
}

@PreviewLightDark
@Composable
private fun NotesPreview() {
    PocketTheme {
        NotesContent(NotesUiState.Ready(listOf(Note(1, "Buy milk"))), onAdd = { _, _ -> }, onDelete = {}, onLoad = {})
    }
}
