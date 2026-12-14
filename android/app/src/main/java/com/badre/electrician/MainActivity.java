package com.badre.electrician;

import android.Manifest;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Only the admin app declares the SMS permission; the customer app has no payment reader.
        if (declaresSmsPermission()) registerPlugin(UpiSmsPlugin.class);
        super.onCreate(savedInstanceState);
    }

    private boolean declaresSmsPermission() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_PERMISSIONS);
            if (info.requestedPermissions == null) return false;
            for (String permission : info.requestedPermissions) {
                if (Manifest.permission.RECEIVE_SMS.equals(permission)) return true;
            }
        } catch (Exception ignored) {
            // Treat an unreadable package as the customer app.
        }
        return false;
    }
}
