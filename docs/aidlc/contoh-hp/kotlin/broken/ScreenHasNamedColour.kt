// Broken on purpose: a colour by its name is one of its own too.
package com.example.pocket.feature.quote.presentation

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

@Composable
fun ScreenHasNamedColour() = Text("Quote", color = Color.Red)
