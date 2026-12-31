package com.example.pocket.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

/** What is not named here keeps the size of Material 3. */
internal val AppTypography =
    Typography(
        headlineMedium = TextStyle(fontWeight = FontWeight.SemiBold, fontSize = 28.sp, lineHeight = 36.sp),
        titleLarge = TextStyle(fontWeight = FontWeight.Medium, fontSize = 22.sp, lineHeight = 30.sp),
        bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 24.sp),
    )
