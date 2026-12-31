package com.example.pocket.ui.theme

import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

internal val LightColors =
    lightColorScheme(
        primary = Color(0xFF1F6F5C),
        onPrimary = Color(0xFFFFFFFF),
        secondaryContainer = Color(0xFFD3E8E0),
        onSecondaryContainer = Color(0xFF0B2A22),
        background = Color(0xFFFAFBFA),
        onBackground = Color(0xFF17201D),
        surface = Color(0xFFFAFBFA),
        onSurface = Color(0xFF17201D),
        onSurfaceVariant = Color(0xFF4A5753),
        surfaceContainer = Color(0xFFEFF3F1),
        outline = Color(0xFF6F7C78),
        outlineVariant = Color(0xFFCBD4D1),
        error = Color(0xFFB3261E),
        onError = Color(0xFFFFFFFF),
    )

internal val DarkColors =
    darkColorScheme(
        primary = Color(0xFF7FD6BE),
        onPrimary = Color(0xFF00382C),
        secondaryContainer = Color(0xFF24463C),
        onSecondaryContainer = Color(0xFFD3E8E0),
        background = Color(0xFF101614),
        onBackground = Color(0xFFE2E8E5),
        surface = Color(0xFF101614),
        onSurface = Color(0xFFE2E8E5),
        onSurfaceVariant = Color(0xFFB3BFBB),
        surfaceContainer = Color(0xFF1B2320),
        outline = Color(0xFF84918D),
        outlineVariant = Color(0xFF3A4541),
        error = Color(0xFFF2B8B5),
        onError = Color(0xFF601410),
    )
