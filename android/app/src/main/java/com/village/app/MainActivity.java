package com.village.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BiometricAuth.class);
        registerPlugin(MobileCheckIn.class);
        super.onCreate(savedInstanceState);
    }
}
