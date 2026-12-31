// Broken on purpose: a library written out in full is used as much as an imported one.
package com.example.pocket.feature.quote.presentation

fun fullNameWithoutImport() = retrofit2.Retrofit.Builder().baseUrl("https://example.com/").build()
