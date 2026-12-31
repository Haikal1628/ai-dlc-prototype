package com.example.pocket.core.network

import kotlinx.serialization.SerializationException
import retrofit2.HttpException
import java.io.IOException

/** Calls the API. No connection, an error answer and an unreadable answer become a failure; any other error is a bug and is thrown. */
suspend fun <T> apiResult(call: suspend () -> T): Result<T> =
    try {
        Result.success(call())
    } catch (e: IOException) {
        Result.failure(e)
    } catch (e: HttpException) {
        Result.failure(e)
    } catch (e: SerializationException) {
        Result.failure(e)
    }
