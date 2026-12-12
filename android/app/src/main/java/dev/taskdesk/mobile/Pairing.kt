package dev.taskdesk.mobile

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.File
import java.net.URI
import java.net.URLDecoder
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Host, port and token of the phone listener (server/mobile.ts), like `Pairing` in ios/Taskdesk/API.swift. Host and
 * port live in the app's preferences; the token only in a file encrypted with an Android Keystore key that never
 * leaves the phone (no backup: data_extraction_rules.xml).
 */
data class Pairing(val host: String, val port: Int, val token: String, val mesh: MeshLink? = null) {
    /** The demo ("Try the demo"): `Api` answers from `Demo`, nothing leaves the phone. */
    val isDemo: Boolean get() = host == Demo.HOST
    /** The phone listener's address on the tailnet. On the Taskdesk network the requests go to the local proxy instead
     *  (`MeshNode.base`); this is then only the server's name, for Settings. */
    val baseUrl: String get() = if (mesh != null) tr("Taskdesk network · {host}", "host" to host) else "http://${if (host.contains(':')) "[$host]" else host}:$port"

    companion object {
        const val DEFAULT_PORT = 5272
        val demo = Pairing(Demo.HOST, DEFAULT_PORT, "demo")

        /** taskdesk://pair?host=100.x.y.z&port=5272&token=… (⇧I in the web UI). Only tailnet hosts. */
        fun parse(link: String): Pairing? {
            val u = runCatching { URI(link.trim()) }.getOrNull() ?: return null
            if (u.scheme != "taskdesk" || u.host != "pair") return null
            val q = (u.rawQuery ?: return null).split('&').mapNotNull {
                val i = it.indexOf('=')
                if (i <= 0) null else it.substring(0, i) to URLDecoder.decode(it.substring(i + 1), "UTF-8")
            }.toMap()
            val host = q["host"] ?: return null
            val token = q["token"] ?: return null
            if (!isTailnet(host) || token.length < 32) return null
            return Pairing(host, q["port"]?.toIntOrNull() ?: DEFAULT_PORT, token)
        }

        /**
         * taskdesk://join?control=https://…&target=<name>:5272&key=…&token=… (Settings › Taskdesk network › Add a
         * phone, docs/mesh.md): the server's own network instead of Tailscale. The key joins this phone's node once;
         * it is never stored. Only an https control URL and a plain host name as the target.
         */
        fun parseJoin(link: String): Join? {
            val u = runCatching { URI(link.trim()) }.getOrNull() ?: return null
            if (u.scheme != "taskdesk" || u.host != "join") return null
            val q = query(u.rawQuery ?: return null)
            val control = q["control"] ?: return null
            val target = q["target"] ?: return null
            val key = q["key"]?.takeIf { it.isNotEmpty() && it.length <= 200 && it.all { c -> c.isLetterOrDigit() || c == '-' || c == '_' } } ?: return null
            val token = q["token"]?.takeIf { it.length >= 32 } ?: return null
            val cu = runCatching { URI(control) }.getOrNull() ?: return null
            if (cu.scheme != "https" || cu.host.isNullOrEmpty() || !(cu.path.isNullOrEmpty() || cu.path == "/") || cu.rawQuery != null || cu.userInfo != null) return null
            val i = target.lastIndexOf(':')
            if (i <= 0) return null
            val name = target.substring(0, i)
            val port = target.substring(i + 1).toIntOrNull()?.takeIf { it in 1..65535 } ?: return null
            if (!Regex("^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$", RegexOption.IGNORE_CASE).matches(name)) return null
            return Join(Pairing(name, port, token, MeshLink(control.trimEnd('/'), target)), key)
        }

        /**
         * A computer's join code (a new server's setup, `sudo taskdesk-join`, Add a computer): control, target and key
         * but no token. The phone cannot join with it (it has no phone-listener token); the pairing screen says to make
         * a phone code instead (issue #1075).
         */
        fun isComputerJoin(link: String): Boolean {
            val u = runCatching { URI(link.trim()) }.getOrNull() ?: return false
            if (u.scheme != "taskdesk" || u.host != "join") return false
            val q = query(u.rawQuery ?: return false)
            return listOf("control", "target", "key").all { !q[it].isNullOrEmpty() } && q["token"].isNullOrEmpty()
        }

        /** What the app says to a computer's join code (`isComputerJoin`) instead of "not a connection link". */
        fun computerCodeHint(): String =
            tr("This code is for a computer. On a computer that is in already, open Settings › Places › Taskdesk network › Add a phone and scan that code.")

        /** Full error text for a `taskdesk://join` link that could not be used (#1358). */
        fun joinLinkError(link: String): String =
            if (isComputerJoin(link)) computerCodeHint() else tr("Not a Taskdesk network join code.")

        private fun query(raw: String): Map<String, String> = raw.split('&').mapNotNull {
            val i = it.indexOf('=')
            if (i <= 0) null else it.substring(0, i) to URLDecoder.decode(it.substring(i + 1), "UTF-8")
        }.toMap()

        /** Only Tailscale addresses (100.64.0.0/10) or MagicDNS names: a link cannot point the app at another server. */
        fun isTailnet(host: String): Boolean {
            if (host.endsWith(".ts.net") && host.length > ".ts.net".length) return true
            val p = host.split('.')
            if (p.size != 4) return false
            val n = p.map { it.toIntOrNull() ?: return false }
            return n.all { it in 0..255 } && n[0] == 100 && n[1] in 64..127
        }

        fun load(ctx: Context): Pairing? {
            val prefs = ctx.getSharedPreferences("pairing", Context.MODE_PRIVATE)
            val host = prefs.getString("host", null)?.takeIf { it.isNotEmpty() } ?: return null
            val token = TokenStore.read(ctx) ?: return null
            val control = prefs.getString("meshControl", null)
            val target = prefs.getString("meshTarget", null)
            val mesh = if (control != null && target != null) MeshLink(control, target) else null
            return Pairing(host, prefs.getInt("port", DEFAULT_PORT), token, mesh)
        }

        fun clear(ctx: Context) {
            ctx.getSharedPreferences("pairing", Context.MODE_PRIVATE).edit().clear().apply()
            TokenStore.clear(ctx)
        }
    }

    fun save(ctx: Context) {
        TokenStore.write(ctx, token)
        ctx.getSharedPreferences("pairing", Context.MODE_PRIVATE).edit().putString("host", host).putInt("port", port)
            .putString("meshControl", mesh?.control).putString("meshTarget", mesh?.target).apply()
    }
}

/** The Taskdesk network of a pairing: the server's control URL and its name and phone port on the network. */
data class MeshLink(val control: String, val target: String)

/** A scanned join code: the pairing and the one-time key for this phone's first start. */
data class Join(val pairing: Pairing, val key: String) {
    override fun toString() = "Join(${pairing.mesh})"
}

/** The pairing token, AES-GCM with a Keystore key (StrongBox when the phone has one). */
object TokenStore {
    private const val ALIAS = "taskdesk-token"
    private fun file(ctx: Context) = File(ctx.noBackupFilesDir, "token.bin")

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        fun make(strongBox: Boolean): SecretKey {
            val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            val spec = KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setIsStrongBoxBacked(strongBox)
                .build()
            gen.init(spec)
            return gen.generateKey()
        }
        return runCatching { make(true) }.getOrElse { make(false) }
    }

    fun write(ctx: Context, token: String) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key())
        val out = c.iv + c.doFinal(token.toByteArray())
        file(ctx).writeText(Base64.encodeToString(out, Base64.NO_WRAP))
    }

    fun read(ctx: Context): String? = runCatching {
        val f = file(ctx)
        if (!f.exists()) return null
        val raw = Base64.decode(f.readText(), Base64.NO_WRAP)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, raw.copyOfRange(0, 12)))
        String(c.doFinal(raw.copyOfRange(12, raw.size)))
    }.getOrNull()

    fun clear(ctx: Context) {
        file(ctx).delete()
        runCatching { KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(ALIAS) }
    }
}
