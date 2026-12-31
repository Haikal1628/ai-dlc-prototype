// Broken on purpose: colours and text sizes stand in ui/theme only, or dark mode cannot follow.
package com.example.pocket.feature.quote.presentation

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

@Composable
fun ScreenHasOwnColour() = Text("Quote", color = Color(0xFF1F6F5C))
