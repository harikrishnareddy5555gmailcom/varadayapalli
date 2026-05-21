package com.village.app;

import android.os.Build;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.Executor;

@CapacitorPlugin(name = "BiometricAuth")
public class BiometricAuth extends Plugin {
    private int getAuthenticators() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return BiometricManager.Authenticators.BIOMETRIC_STRONG |
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL;
        }

        return BiometricManager.Authenticators.BIOMETRIC_STRONG;
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        try {
            JSObject result = new JSObject();
            int status = BiometricManager.from(getContext()).canAuthenticate(getAuthenticators());
            result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
            result.put("status", status);
            result.put("apiLevel", Build.VERSION.SDK_INT);
            call.resolve(result);
        } catch (Exception exception) {
            call.reject("Device security check failed", exception);
        }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        try {
            int authenticators = getAuthenticators();
            int status = BiometricManager.from(getContext()).canAuthenticate(authenticators);
            if (status != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("Device lock or fingerprint is not available");
                return;
            }

            FragmentActivity activity = getActivity();
            if (activity == null) {
                call.reject("Authentication is not available right now");
                return;
            }

            activity.runOnUiThread(() -> {
                try {
                    String title = call.getString("title", "Unlock Village Connect");
                    String subtitle = call.getString("subtitle", "Use fingerprint or device screen lock");

                    Executor executor = ContextCompat.getMainExecutor(getContext());
                    BiometricPrompt prompt = new BiometricPrompt(activity, executor, new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            JSObject response = new JSObject();
                            response.put("authenticated", true);
                            call.resolve(response);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            call.reject(errString.toString());
                        }

                        @Override
                        public void onAuthenticationFailed() {
                        }
                    });

                    BiometricPrompt.PromptInfo.Builder promptInfoBuilder = new BiometricPrompt.PromptInfo.Builder()
                            .setTitle(title)
                            .setSubtitle(subtitle);

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        promptInfoBuilder.setAllowedAuthenticators(authenticators);
                    } else {
                        promptInfoBuilder
                                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                                .setNegativeButtonText("Cancel");
                    }

                    prompt.authenticate(promptInfoBuilder.build());
                } catch (Exception exception) {
                    call.reject("Device authentication failed", exception);
                }
            });
        } catch (Exception exception) {
            call.reject("Device authentication failed", exception);
        }
    }
}
