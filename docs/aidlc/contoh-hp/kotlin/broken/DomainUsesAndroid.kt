// Broken on purpose: decisions know no Android and no database, so that a test needs nothing but the values.
package com.example.pocket.feature.notes.domain.usecase

import android.content.Context
import androidx.room.Room

class DomainUsesAndroid(private val context: Context) {
    fun open() = Room.databaseBuilder(context, androidx.room.RoomDatabase::class.java, "pocket.db")
}
