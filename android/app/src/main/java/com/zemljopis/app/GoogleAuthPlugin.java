package com.zemljopis.app;

import android.app.Activity;
import android.os.CancellationSignal;
import java.util.HashSet;
import java.util.Set;

import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * Native Sign in with Google bridge for the Capacitor WebView.
 * The returned ID token is verified exclusively by the application server.
 */
@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {
    private final Set<CancellationSignal> requests = new HashSet<>();
    private boolean destroyed;
    private final android.os.Handler timer = new android.os.Handler(android.os.Looper.getMainLooper());

    private synchronized CancellationSignal beginRequest(PluginCall call, long timeout) {
        if (destroyed) return null;
        CancellationSignal signal = new CancellationSignal();
        requests.add(signal);
        timer.postAtTime(() -> {
            if (!finishRequest(signal)) return;
            signal.cancel();
            call.reject("Potvrda je istekla.", "GOOGLE_ISTEK");
        }, signal, android.os.SystemClock.uptimeMillis() + timeout);
        return signal;
    }

    private synchronized boolean finishRequest(CancellationSignal signal) {
        timer.removeCallbacksAndMessages(signal);
        return requests.remove(signal);
    }

    @Override
    protected void handleOnDestroy() {
        CancellationSignal[] pending;
        synchronized (this) {
            destroyed = true;
            pending = requests.toArray(new CancellationSignal[0]);
            requests.clear();
            timer.removeCallbacksAndMessages(null);
        }
        for (CancellationSignal signal : pending) signal.cancel();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        final Activity activity = getActivity();
        final String serverClientId = BuildConfig.GOOGLE_WEB_CLIENT_ID == null
            ? ""
            : BuildConfig.GOOGLE_WEB_CLIENT_ID.trim();

        if (activity == null || activity.isFinishing() || activity.isDestroyed()) {
            call.reject("Google prijava trenutno nije dostupna.", "GOOGLE_ACTIVITY_NEDOSTUPNA");
            return;
        }
        if (serverClientId.isEmpty()) {
            call.reject(
                "Google prijava nije podešena u Android izdanju.",
                "GOOGLE_CLIENT_ID_NIJE_PODESEN"
            );
            return;
        }

        // Server šalje ID samo radi poređenja. Za prijavu se koristi ID iz aplikacije.
        String expectedId = call.getString("webId", "").trim();
        if (!expectedId.isEmpty() && !serverClientId.equals(expectedId)) {
            call.reject("Podešavanja prijave se ne podudaraju.", "GOOGLE_KLIJENT_RAZLICIT");
            return;
        }
        final CancellationSignal signal = beginRequest(call, 110000L);
        if (signal == null) return;
        try {
            GetSignInWithGoogleOption.Builder optionBuilder =
                new GetSignInWithGoogleOption.Builder(serverClientId);
            String nonce = call.getString("nonce", "").trim();
            if (!nonce.matches("[A-Za-z0-9_-]{43}")) {
                if (finishRequest(signal)) call.reject("Zatraži novu potvrdu.", "GOOGLE_NONCE_NEISPRAVAN");
                return;
            }
            optionBuilder.setNonce(nonce);

            GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(optionBuilder.build())
                .build();

            CredentialManager.create(getContext()).getCredentialAsync(
                activity,
                request,
                signal,
                ContextCompat.getMainExecutor(getContext()),
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        if (!finishRequest(signal)) return;
                        Credential credential = result.getCredential();
                        if (!(credential instanceof CustomCredential)
                            || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                            call.reject("Google nije vratio važeću potvrdu identiteta.", "GOOGLE_POGRESAN_TIP_POTVRDE");
                            return;
                        }

                        try {
                            GoogleIdTokenCredential googleCredential = GoogleIdTokenCredential.createFrom(
                                ((CustomCredential) credential).getData()
                            );
                            JSObject odgovor = new JSObject();
                            odgovor.put("idToken", googleCredential.getIdToken());
                            call.resolve(odgovor);
                        } catch (Exception error) {
                            call.reject("Google potvrdu identiteta nije moguće pročitati.", "GOOGLE_TOKEN_NEISPRAVAN", error);
                        }
                    }

                    @Override
                    public void onError(GetCredentialException error) {
                        if (!finishRequest(signal)) return;
                        if (error instanceof GetCredentialCancellationException) {
                            call.reject("Prijava je otkazana.", "GOOGLE_OTKAZANO");
                            return;
                        }
                        call.reject("Google prijava je prekinuta ili trenutno nije dostupna.", "GOOGLE_PRIJAVA_NIJE_USPELA", error);
                    }
                }
            );
        } catch (Exception error) {
            if (finishRequest(signal)) call.reject("Google prijavu nije moguće pokrenuti.", "GOOGLE_PRIJAVA_NIJE_USPELA", error);
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        final CancellationSignal signal = beginRequest(call, 4500L);
        if (signal == null) return;
        try {
            CredentialManager.create(getContext()).clearCredentialStateAsync(
                new ClearCredentialStateRequest(ClearCredentialStateRequest.TYPE_CLEAR_CREDENTIAL_STATE),
                signal,
                ContextCompat.getMainExecutor(getContext()),
                new CredentialManagerCallback<Void, ClearCredentialException>() {
                    @Override
                    public void onResult(Void ignored) {
                        if (!finishRequest(signal)) return;
                        call.resolve();
                    }

                    @Override
                    public void onError(ClearCredentialException error) {
                        if (!finishRequest(signal)) return;
                        call.reject("Google odjava nije potvrđena.", "GOOGLE_ODJAVA");
                    }
                }
            );
        } catch (Exception error) {
            if (finishRequest(signal)) call.reject("Google odjava nije potvrđena.", "GOOGLE_ODJAVA");
        }
    }
}
