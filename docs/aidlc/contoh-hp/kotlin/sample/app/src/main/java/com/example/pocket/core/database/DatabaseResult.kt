package com.example.pocket.core.database

import android.database.SQLException

/** Changes the store of the phone. A full or damaged store becomes a failure; any other error is a bug and is thrown. */
suspend fun databaseResult(change: suspend () -> Unit): Result<Unit> =
    try {
        change()
        Result.success(Unit)
    } catch (e: SQLException) {
        Result.failure(e)
    }
