import java.io.OutputStream;
import java.io.InputStream;
import java.security.CodeSigner;
import java.util.*;
import java.util.jar.*;

// JDK 17+. Čitanje do EOF uključuje proveru potpisa svakog unosa.
// Bez keystore-a, mreže, ispisa sertifikata ili identiteta potpisnika.
class Potpis63 {
    static String check(String path) {
        try (JarFile jar = new JarFile(path, true)) {
            Set<CodeSigner> common = null;
            Set<String> seen = new HashSet<>();
            boolean unsigned = false;
            for (var entries = jar.entries(); entries.hasMoreElements();) {
                JarEntry e = entries.nextElement();
                String name = e.getName();
                if (!seen.add(name)) return "INVALID";
                if (e.isDirectory()) continue;
                if (name.toUpperCase(Locale.ROOT).matches(
                        "META-INF/(MANIFEST[.]MF|[A-Z0-9_-]{1,8}[.](SF|RSA|DSA|EC))")) continue;
                try (InputStream stream = jar.getInputStream(e)) {
                    stream.transferTo(OutputStream.nullOutputStream());
                }
                CodeSigner[] signers = e.getCodeSigners();
                if (signers == null || signers.length == 0) {
                    unsigned = true;
                    continue;
                }
                Set<CodeSigner> current = new HashSet<>(Arrays.asList(signers));
                if (common == null) common = current;
                else if (!common.equals(current)) return "MIXED";
            }
            if (common == null) return "UNSIGNED";
            return unsigned ? "PARTIAL" : "VERIFIED";
        } catch (Exception ex) {
            return "INVALID";
        }
    }

    public static void main(String[] args) {
        boolean ok = args.length > 0;
        for (String path : args) {
            String result = check(path);
            System.out.println(result);
            ok &= result.equals("VERIFIED");
        }
        if (!ok) System.exit(1);
    }
}
