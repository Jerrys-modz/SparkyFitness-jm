package com.sparkyapps.sparkyfitness.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * The custom widgets as the app drew them (androidCustomWidgetPlan.ts), and
 * which one each placed widget shows. The choice outlives an account change;
 * what the widgets show does not.
 */
internal object CustomWidgetStore {
    private const val PREFS = "SparkyCustomWidgets"
    private const val KEY_PLANS = "plans"

    class Choice(val id: String, val name: String)

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun choiceKey(appWidgetId: Int) = "choice_$appWidgetId"

    fun save(context: Context, json: String): Boolean =
        prefs(context).edit().putString(KEY_PLANS, json).commit()

    fun clear(context: Context): Boolean = prefs(context).edit().remove(KEY_PLANS).commit()

    private fun stored(context: Context): JSONObject? = try {
        prefs(context).getString(KEY_PLANS, null)?.let { JSONObject(it) }
    } catch (e: Exception) {
        null
    }

    private fun JSONObject.plans(): List<JSONObject> {
        val plans = optJSONArray("plans") ?: JSONArray()
        return (0 until plans.length()).mapNotNull { plans.optJSONObject(it) }
    }

    /** The day the figures are for. */
    fun date(context: Context): String = stored(context)?.optString("date") ?: ""

    fun choices(context: Context): List<Choice> =
        stored(context)?.plans().orEmpty().map { Choice(it.optString("id"), it.optString("name")) }

    fun chosen(context: Context, appWidgetId: Int): String? =
        prefs(context).getString(choiceKey(appWidgetId), null)

    fun choose(context: Context, appWidgetId: Int, planId: String) {
        prefs(context).edit().putString(choiceKey(appWidgetId), planId).commit()
    }

    fun forget(context: Context, appWidgetIds: IntArray) {
        val editor = prefs(context).edit()
        appWidgetIds.forEach { editor.remove(choiceKey(it)) }
        editor.commit()
    }

    /** The first widget until one is chosen; none once the chosen one is deleted. */
    fun plan(context: Context, appWidgetId: Int): JSONObject? {
        val plans = stored(context)?.plans().orEmpty()
        val chosen = chosen(context, appWidgetId) ?: return plans.firstOrNull()
        return plans.firstOrNull { it.optString("id") == chosen }
    }
}
