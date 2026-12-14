package com.badre.electrician;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Lets the admin turn this phone into the payment reader (bank credit SMS only). */
@CapacitorPlugin(
    name = "UpiSms",
    permissions = { @Permission(alias = "sms", strings = { Manifest.permission.RECEIVE_SMS }) }
)
public class UpiSmsPlugin extends Plugin {

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(UpiSmsSender.PREFS, Context.MODE_PRIVATE);
    }

    private JSObject currentStatus() {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        result.put("configured", !prefs().getString("token", "").isEmpty());
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(currentStatus());
    }

    @PluginMethod
    public void enable(PluginCall call) {
        String token = call.getString("token", "");
        String endpoint = call.getString("endpoint", "");
        if (token == null || !token.matches("^[0-9a-f]{64}$") || endpoint == null || !endpoint.startsWith("https://")) {
            call.reject("Invalid reader settings");
            return;
        }
        prefs().edit().putString("token", token).putString("endpoint", endpoint).apply();
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionCallback");
        } else {
            call.resolve(currentStatus());
        }
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        call.resolve(currentStatus());
    }

    @PluginMethod
    public void disable(PluginCall call) {
        prefs().edit().clear().apply();
        call.resolve();
    }

    @PluginMethod
    public void flush(PluginCall call) {
        final Context context = getContext().getApplicationContext();
        new Thread(() -> UpiSmsSender.send(context, null, null)).start();
        call.resolve();
    }
}
