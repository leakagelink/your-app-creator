package com.badre.electrician;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Sends bank credit SMS to the server; keeps the ones that failed and retries them later. */
final class UpiSmsSender {

    static final String PREFS = "upi_sms_reader";
    private static final String QUEUE = "queue";
    private static final int MAX_QUEUE = 25;

    private UpiSmsSender() {}

    static boolean isConfigured(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return !prefs.getString("token", "").isEmpty() && !prefs.getString("endpoint", "").isEmpty();
    }

    static boolean looksLikeBankCredit(String sender, String body) {
        if (sender == null || body == null) return false;
        // Banks use a named sender ID, never a plain phone number.
        if (!sender.matches("^[A-Za-z0-9-]{3,15}$") || !sender.matches(".*[A-Za-z].*")) return false;
        String text = body.toLowerCase(Locale.ROOT);
        boolean credit = text.contains("credited") || text.contains("received") || text.contains("deposited");
        boolean money = text.contains("rs") || text.contains("inr") || text.contains("₹");
        return credit && money && !text.contains("otp") && !text.contains("debited");
    }

    /** Sends the queued messages plus the new one (sender/body may be null to only retry). */
    static synchronized void send(Context context, String sender, String body) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String token = prefs.getString("token", "");
        String endpoint = prefs.getString("endpoint", "");
        if (token.isEmpty() || endpoint.isEmpty()) return;
        try {
            JSONArray queue = new JSONArray(prefs.getString(QUEUE, "[]"));
            if (sender != null && body != null) {
                JSONObject item = new JSONObject();
                item.put("sender", sender);
                item.put("body", body.length() > 1900 ? body.substring(0, 1900) : body);
                queue.put(item);
            }
            JSONArray failed = new JSONArray();
            for (int i = Math.max(0, queue.length() - MAX_QUEUE); i < queue.length(); i++) {
                JSONObject item = queue.getJSONObject(i);
                if (!post(endpoint, token, item.toString())) failed.put(item);
            }
            prefs.edit().putString(QUEUE, failed.toString()).apply();
        } catch (Exception ignored) {
            // A broken queue must never crash the receiver.
            prefs.edit().remove(QUEUE).apply();
        }
    }

    /** True when the server answered (accepted or refused for good); false to retry later. */
    private static boolean post(String endpoint, String token, String json) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(endpoint).openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            byte[] payload = json.getBytes(StandardCharsets.UTF_8);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(payload);
            }
            int code = connection.getResponseCode();
            return code < 500 && code != 408 && code != 429;
        } catch (Exception e) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
