package com.zemljopis.app;

import android.app.Activity;
import android.os.CancellationSignal;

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
import androidx.credentials.exceptions.GetCredentialInterruptedException;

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
    // Lifecycle događaji, pozivi i odgovori obrađuju se na glavnoj niti.
    private final android.os.Handler timer = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean destroyed;
    private boolean paused;
    private CancellationSignal active;
    private PluginCall pending;
    private boolean signingIn;
    private Runnable deferred;

    private CancellationSignal beginRequest(PluginCall call, boolean login, long timeout) {
        if (destroyed) {
            call.reject("Google zahtev je prekinut.", "GOOGLE_PREKINUTO");
            return null;
        }
        if (active != null) {
            if (login || !signingIn) {
                call.reject("Google zahtev je već u toku.", "GOOGLE_U_TOKU");
                return null;
            }
            // Odjava poništava i rezultat koji još čeka povratak u aplikaciju.
            interruptRequest();
        }
        CancellationSignal signal = new CancellationSignal();
        active = signal;
        pending = call;
        signingIn = login;
        timer.postAtTime(() -> {
            if (!finishRequest(signal)) return;
            call.reject("Potvrda je istekla.", "GOOGLE_ISTEK");
            signal.cancel();
        }, signal, android.os.SystemClock.uptimeMillis() + timeout);
        return signal;
    }

    private boolean finishRequest(CancellationSignal signal) {
        if (active != signal) return false;
        timer.removeCallbacksAndMessages(signal);
        active = null;
        pending = null;
        deferred = null;
        signingIn = false;
        return true;
    }

    private void interruptRequest() {
        CancellationSignal signal = active;
        PluginCall call = pending;
        if (signal == null || !finishRequest(signal)) return;
        call.reject("Google zahtev je prekinut.", "GOOGLE_PREKINUTO");
        signal.cancel();
    }

    private void deliver(CancellationSignal signal, Runnable result) {
        if (active != signal || deferred != null) return;
        if (paused) {
            deferred = result;
        } else if (finishRequest(signal)) {
            result.run();
        }
    }

    @Override
    protected void handleOnPause() {
        paused = true;
        super.handleOnPause();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        paused = false;
        if (deferred == null) return;
        CancellationSignal signal = active;
        timer.post(() -> {
            if (active != signal || paused || deferred == null) return;
            Runnable result = deferred;
            if (finishRequest(signal)) result.run();
        });
    }

    @Override
    protected void handleOnDestroy() {
        destroyed = true;
        interruptRequest();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        timer.post(() -> startSignIn(call));
    }

    private void startSignIn(PluginCall call) {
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
        final CancellationSignal signal = beginRequest(call, true, 110000L);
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
                        deliver(signal, () -> resolveCredential(call, result));
                    }

                    @Override
                    public void onError(GetCredentialException error) {
                        deliver(signal, () -> {
                            if (error instanceof GetCredentialInterruptedException) {
                                call.reject("Google prijava je prekinuta.", "GOOGLE_PREKINUTO");
                            } else if (error instanceof GetCredentialCancellationException) {
                                call.reject("Prijava je otkazana.", "GOOGLE_OTKAZANO");
                            } else {
                                call.reject("Google prijava trenutno nije dostupna.", "GOOGLE_PRIJAVA_NIJE_USPELA");
                            }
                        });
                    }
                }
            );
        } catch (Exception error) {
            if (finishRequest(signal)) call.reject("Google prijavu nije moguće pokrenuti.", "GOOGLE_PRIJAVA_NIJE_USPELA");
        }
    }

    private void resolveCredential(PluginCall call, GetCredentialResponse result) {
        try {
            Credential credential = result.getCredential();
            if (!(credential instanceof CustomCredential)
                || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                call.reject("Google nije vratio važeću potvrdu identiteta.", "GOOGLE_POGRESAN_TIP_POTVRDE");
                return;
            }
            GoogleIdTokenCredential googleCredential = GoogleIdTokenCredential.createFrom(
                ((CustomCredential) credential).getData()
            );
            JSObject odgovor = new JSObject();
            odgovor.put("idToken", googleCredential.getIdToken());
            call.resolve(odgovor);
        } catch (Exception error) {
            call.reject("Google potvrdu identiteta nije moguće pročitati.", "GOOGLE_TOKEN_NEISPRAVAN");
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        timer.post(() -> startSignOut(call));
    }

    private void startSignOut(PluginCall call) {
        final CancellationSignal signal = beginRequest(call, false, 4500L);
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
