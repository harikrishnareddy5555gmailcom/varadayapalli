package com.village.app;

import android.content.Context;
import android.os.Build;
import android.telephony.TelephonyManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MobileCheckIn")
public class MobileCheckIn extends Plugin {

    @PluginMethod
    public void isAndroidMobile(PluginCall call) {
        JSObject result = new JSObject();
        result.put("isAndroid", true);
        result.put("platform", "android");
        result.put("deviceManufacturer", Build.MANUFACTURER);
        result.put("deviceModel", Build.MODEL);
        result.put("deviceApiLevel", Build.VERSION.SDK_INT);
        call.resolve(result);
    }

    @PluginMethod
    public void getMobileStatus(PluginCall call) {
        Context context = getContext();
        boolean hasTelephony = false;

        try {
            TelephonyManager telephonyManager = (TelephonyManager) context.getSystemService(Context.TELEPHONY_SERVICE);
            hasTelephony = telephonyManager != null && telephonyManager.getPhoneType() != TelephonyManager.PHONE_TYPE_NONE;
        } catch (Exception ignored) {
        }

        JSObject result = new JSObject();
        result.put("isMobileDevice", true);
        result.put("hasTelephony", hasTelephony);
        result.put("manufacturer", Build.MANUFACTURER);
        result.put("model", Build.MODEL);
        result.put("apiLevel", Build.VERSION.SDK_INT);
        result.put("checkInReady", true);
        call.resolve(result);
    }
}
