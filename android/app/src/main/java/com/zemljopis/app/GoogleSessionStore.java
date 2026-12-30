package com.zemljopis.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** All operations run on the plugin's single session executor. */
final class GoogleSessionStore {
    private static final String PROVIDER = "AndroidKeyStore";
    private static final String PREFIX = "zemljopis.google.session.v1.";
    private static final String ALIAS = PREFIX + "key";
    private static final String MODE = "AES/GCM/NoPadding";
    private static final int IV = 12, TAG = 16, LENGTH = 43;
    private static final byte VERSION = 1;

    private final AtomicFile installationFile;
    private final AtomicFile sessionFile;

    static final class Conflict extends Exception {}

    GoogleSessionStore(Context context) throws IOException {
        File directory = context.getNoBackupFilesDir();
        if (directory == null || !directory.isDirectory()) throw new IOException();
        installationFile = new AtomicFile(new File(directory, "google-installation-v1"));
        sessionFile = new AtomicFile(new File(directory, "google-session-v1"));
    }

    static boolean valid(String value) {
        return value != null && value.matches("[A-Za-z0-9_-]{43}");
    }

    private static boolean exists(AtomicFile file) {
        File base = file.getBaseFile();
        return base.exists() || new File(base.getPath() + ".bak").exists();
    }

    private static byte[] read(AtomicFile file, int size) throws IOException {
        if (!exists(file)) return null;
        try (FileInputStream in = file.openRead()) {
            byte[] bytes = new byte[size];
            int offset = 0;
            while (offset < size) {
                int n = in.read(bytes, offset, size - offset);
                if (n <= 0) throw new IOException();
                offset += n;
            }
            if (in.read() != -1) throw new IOException();
            return bytes;
        }
    }

    private static void commit(AtomicFile file, byte[] bytes) throws IOException {
        FileOutputStream out = file.startWrite();
        try {
            out.write(bytes);
            out.getFD().sync();
        } catch (IOException | RuntimeException e) {
            file.failWrite(out);
            throw e;
        }
        file.finishWrite(out);
        // AtomicFile may report a failed rename only in the system log.
        if (!Arrays.equals(bytes, read(file, bytes.length))) throw new IOException();
    }

    String installation() throws IOException {
        byte[] random = read(installationFile, 32);
        if (random == null) {
            random = new byte[32];
            new SecureRandom().nextBytes(random);
            commit(installationFile, random);
        }
        return Base64.encodeToString(random, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }

    private static KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance(PROVIDER);
        store.load(null);
        return store;
    }

    private static SecretKey key(boolean create) throws Exception {
        SecretKey existing = (SecretKey) keyStore().getKey(ALIAS, null);
        if (existing != null) return existing;
        if (!create) throw new IOException();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    private static byte[] aad(String installation) {
        return (PREFIX + installation).getBytes(StandardCharsets.US_ASCII);
    }

    String token(String installation) throws Exception {
        byte[] bytes = read(sessionFile, 1 + IV + LENGTH + TAG);
        if (bytes == null) return "";
        if (bytes[0] != VERSION) throw new IOException();
        Cipher cipher = Cipher.getInstance(MODE);
        cipher.init(Cipher.DECRYPT_MODE, key(false),
            new GCMParameterSpec(TAG * 8, bytes, 1, IV));
        cipher.updateAAD(aad(installation));
        byte[] plain = cipher.doFinal(bytes, 1 + IV, LENGTH + TAG);
        try {
            String result = new String(plain, StandardCharsets.US_ASCII);
            if (!valid(result)) throw new IOException();
            return result;
        } finally {
            Arrays.fill(plain, (byte) 0);
        }
    }

    private void check(String installation, String previous) throws Exception {
        if (!MessageDigest.isEqual(token(installation).getBytes(StandardCharsets.US_ASCII),
                previous.getBytes(StandardCharsets.US_ASCII))) throw new Conflict();
    }

    void write(String value, String previous) throws Exception {
        String id = installation();
        check(id, previous);
        Cipher cipher = Cipher.getInstance(MODE);
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        cipher.updateAAD(aad(id));
        byte[] iv = cipher.getIV();
        if (iv == null || iv.length != IV) throw new IOException();
        byte[] bytes = new byte[1 + IV + LENGTH + TAG];
        bytes[0] = VERSION;
        System.arraycopy(iv, 0, bytes, 1, IV);
        byte[] plain = value.getBytes(StandardCharsets.US_ASCII);
        try {
            if (cipher.doFinal(plain, 0, plain.length, bytes, 1 + IV) != LENGTH + TAG)
                throw new IOException();
        } finally {
            Arrays.fill(plain, (byte) 0);
        }
        commit(sessionFile, bytes);
    }

    void clear(String previous) throws Exception {
        if (previous != null) check(installation(), previous);
        try {
            KeyStore keys = keyStore();
            if (keys.containsAlias(ALIAS)) keys.deleteEntry(ALIAS);
        } finally {
            sessionFile.delete();
            if (exists(sessionFile)) throw new IOException();
        }
    }
}
