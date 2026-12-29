package dev.cea.musicplayer.data

import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * App-private SQLite for the catalog, favorites and playlists. The schema is owned
 * by the TypeScript migrations. Everything runs on one thread, so a transaction
 * started by one call is continued by the next.
 */
@CapacitorPlugin(name = "AppData")
class AppDataPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()

    private val database: SQLiteDatabase by lazy {
        object : SQLiteOpenHelper(context, "library.db", null, 1) {
            override fun onCreate(db: SQLiteDatabase) = Unit
            override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
        }.writableDatabase
    }

    private fun run(call: PluginCall, block: (String, List<Any?>) -> JSObject) {
        worker.execute {
            try {
                val sql = call.getString("sql") ?: throw IllegalArgumentException("sql")
                val array = call.getArray("params") ?: JSArray()
                val params = List(array.length()) { array.get(it).takeUnless { value -> value == JSONObject.NULL } }
                call.resolve(block(sql, params))
            } catch (failure: Exception) {
                call.reject("The library database failed", "DATABASE_FAILED", failure)
            }
        }
    }

    @PluginMethod
    fun execute(call: PluginCall) = run(call) { sql, params ->
        val verb = sql.trimStart().takeWhile { it.isLetter() }.uppercase()
        when (verb) {
            "BEGIN" -> database.beginTransactionNonExclusive()
            "COMMIT" -> {
                database.setTransactionSuccessful()
                database.endTransaction()
            }
            "ROLLBACK" -> if (database.inTransaction()) database.endTransaction()
            "PRAGMA" -> database.rawQuery(sql, null).use { it.moveToFirst() }
            else -> database.execSQL(sql, params.toTypedArray())
        }
        JSObject()
    }

    @PluginMethod
    fun query(call: PluginCall) = run(call) { sql, params ->
        val rows = JSArray()
        database.rawQuery(sql, params.map { it.toString() }.toTypedArray()).use { cursor ->
            while (cursor.moveToNext()) {
                val row = JSObject()
                for (column in 0 until cursor.columnCount) {
                    val value: Any = when (cursor.getType(column)) {
                        Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
                        Cursor.FIELD_TYPE_INTEGER -> cursor.getLong(column)
                        Cursor.FIELD_TYPE_FLOAT -> cursor.getDouble(column)
                        else -> cursor.getString(column)
                    }
                    row.put(cursor.getColumnName(column), value)
                }
                rows.put(row)
            }
        }
        JSObject().put("rows", rows)
    }
}
