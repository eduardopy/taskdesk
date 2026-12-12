package dev.taskdesk.mobile.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import dev.taskdesk.mobile.Pairing
import dev.taskdesk.mobile.tr
import java.net.URLEncoder

private enum class Cam { Asking, Granted, Denied, None }

/**
 * Not paired yet: ⇧I in Taskdesk on the computer shows a QR code of a taskdesk://pair link. This screen asks for the
 * camera and scans it right away; typing the details (or pasting the link) is the fallback below, opened by itself
 * when the camera is denied or missing. The phone's own camera app still opens such a link here too.
 */
@Composable
fun PairScreen(onPair: (String) -> Boolean, onDemo: () -> Unit, joining: Boolean = false, joinError: String? = null) {
    val p = LocalPalette.current
    val clip = LocalClipboardManager.current
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val owner = LocalLifecycleOwner.current
    var cam by remember {
        mutableStateOf(if (!hasCamera(context)) Cam.None else if (cameraAllowed(context)) Cam.Granted else Cam.Asking)
    }
    var manual by remember { mutableStateOf(false) }
    var notPairing by remember { mutableStateOf(false) }
    // The last code seen was a computer's join code (Pairing.isComputerJoin): say how to get a phone code.
    var computerCode by remember { mutableStateOf(false) }
    var link by remember { mutableStateOf("") }
    var host by remember { mutableStateOf("") }
    var port by remember { mutableStateOf(Pairing.DEFAULT_PORT.toString()) }
    var token by remember { mutableStateOf("") }
    var bad by remember { mutableStateOf(false) }
    var badLink by remember { mutableStateOf(false) }
    var badLinkComputer by remember { mutableStateOf(false) }

    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        cam = if (ok) Cam.Granted else Cam.Denied
        if (!ok) manual = true
    }
    LaunchedEffect(Unit) {
        when (cam) {
            Cam.Asking -> ask.launch(Manifest.permission.CAMERA)
            Cam.None -> manual = true
            else -> {}
        }
    }
    // Back from the system settings with the camera allowed: scan at once.
    DisposableEffect(owner) {
        val obs = LifecycleEventObserver { _, e ->
            if (e == Lifecycle.Event.ON_RESUME && cam == Cam.Denied && cameraAllowed(context)) cam = Cam.Granted
        }
        owner.lifecycle.addObserver(obs)
        onDispose { owner.lifecycle.removeObserver(obs) }
    }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(tr("Connect to Taskdesk"), style = MaterialTheme.typography.headlineSmall, color = p.ink)
        Text(
            tr("Scan the phone code from Settings › Places › Taskdesk network › Add a phone, on a computer that is in already. The join link of your server's setup is for a computer: join with the desktop app there first. No Tailscale needed."),
            color = p.inkMuted,
        )
        Text(
            tr("Server in your tailnet instead? Press ⇧I on your computer and scan that code, with Tailscale on, on this phone too."),
            color = p.inkMuted,
        )
        if (joining) Text(tr("Joining the Taskdesk network…"), color = p.ink, style = MaterialTheme.typography.titleMedium)
        if (joinError != null) Text(joinError, color = MaterialTheme.colorScheme.error)
        if (computerCode && cam == Cam.Granted) Text(Pairing.computerCodeHint(), color = MaterialTheme.colorScheme.error)
        val frame = Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(16.dp))
        when (cam) {
            Cam.Granted -> Box(frame) {
                QrScanner(
                    onCode = { code ->
                        if (joining) return@QrScanner
                        if (onPair(code)) {
                            computerCode = false
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        } else {
                            notPairing = true
                            computerCode = Pairing.isComputerJoin(code)
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                )
                if (notPairing && !computerCode) {
                    Text(
                        tr("Not a Taskdesk connection code"),
                        color = Color.White,
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                        modifier = Modifier.align(Alignment.BottomCenter).padding(12.dp)
                            .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(50)).padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
            Cam.Asking -> Box(frame.background(Color.Black))
            Cam.Denied -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(tr("Taskdesk may not use the camera, so it cannot scan the code. Allow it, or enter the details below."), color = p.inkMuted)
                OutlinedButton(onClick = {
                    // Asks again while Android still lets it, else the app's page in the system settings.
                    val act = context as? android.app.Activity
                    if (act?.shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) == true) {
                        ask.launch(Manifest.permission.CAMERA)
                    } else {
                        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
                    }
                }) { Text(tr("Allow the camera")) }
            }
            Cam.None -> Text(tr("This phone has no camera to scan with. Enter the details below."), color = p.inkMuted)
        }

        TextButton(onClick = { manual = !manual }, contentPadding = PaddingValues(0.dp)) {
            Text(if (manual) tr("Hide the details") else tr("Enter the details instead"))
        }
        if (manual) {
            OutlinedTextField(
                value = host, onValueChange = { host = it; bad = false },
                label = { Text(tr("Address, e.g. {example}", "example" to "100.64.0.1")) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            )
            OutlinedTextField(
                value = port, onValueChange = { port = it.filter(Char::isDigit); bad = false },
                label = { Text(tr("Port")) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            )
            OutlinedTextField(
                value = token, onValueChange = { token = it; bad = false },
                label = { Text("Token") }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                visualTransformation = PasswordVisualTransformation(),
                isError = bad,
                supportingText = { if (bad) Text(tr("Not a Taskdesk on your tailnet, or the token is too short.")) },
            )
            Button(
                onClick = { bad = !onPair(pairLink(host.trim(), port, token.trim())) },
                enabled = Pairing.isTailnet(host.trim()) && token.trim().length >= 32,
            ) { Text(tr("Connect")) }
            OutlinedTextField(
                value = link,
                onValueChange = { link = it; badLink = false; badLinkComputer = false },
                label = { Text(tr("Or paste the connection link or join code")) },
                isError = badLink,
                supportingText = {
                    if (badLink) Text(if (badLinkComputer) Pairing.computerCodeHint() else tr("Not a connection link of a Taskdesk on your tailnet, or a Taskdesk network join code."))
                },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
            )
            OutlinedButton(onClick = {
                val text = link.ifBlank { clip.getText()?.text.orEmpty() }
                badLink = !onPair(text)
                badLinkComputer = badLink && Pairing.isComputerJoin(text)
                if (!badLink) link = ""
            }) { Text(if (link.isBlank()) tr("Paste and connect") else tr("Connect with the link")) }
        }
        Text(
            tr("No Taskdesk yet? Try the app with sample tasks first. Nothing leaves this phone."),
            color = p.inkMuted,
            modifier = Modifier.padding(top = 8.dp),
        )
        OutlinedButton(onClick = onDemo) { Text(tr("Try the demo")) }
        TextButton(onClick = { openPrivacy(context) }) { Text(tr("Privacy policy")) }
    }
}

/** The same link the QR code holds, from typed values (`Pairing.parse` checks it like a scanned one). */
private fun pairLink(host: String, port: String, token: String): String {
    fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    return "taskdesk://pair?host=${enc(host)}&port=${enc(port.ifBlank { Pairing.DEFAULT_PORT.toString() })}&token=${enc(token)}"
}
