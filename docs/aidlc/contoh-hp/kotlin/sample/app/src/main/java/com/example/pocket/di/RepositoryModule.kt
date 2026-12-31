package com.example.pocket.di

import com.example.pocket.feature.notes.data.repository.NoteRepositoryImpl
import com.example.pocket.feature.notes.domain.repository.NoteRepository
import com.example.pocket.feature.quote.data.repository.QuoteRepositoryImpl
import com.example.pocket.feature.quote.domain.repository.QuoteRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {
    @Binds
    abstract fun bindNoteRepository(repository: NoteRepositoryImpl): NoteRepository

    @Binds
    abstract fun bindQuoteRepository(repository: QuoteRepositoryImpl): QuoteRepository
}
