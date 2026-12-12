package dev.taskdesk.mobile

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PairingTest {
    private val token = "a".repeat(40)

    @Test
    fun tailnetOnly() {
        assertTrue(Pairing.isTailnet("100.64.0.1"))
        assertTrue(Pairing.isTailnet("100.127.255.254")) // private-scan: allow range edge in a test, no real host
        assertTrue(Pairing.isTailnet("box.tailXXXX.ts.net"))
        assertFalse(Pairing.isTailnet("100.63.0.1")) // private-scan: allow just below the tailnet range, test only
        assertFalse(Pairing.isTailnet("100.128.0.1")) // private-scan: allow just above the tailnet range, test only
        assertFalse(Pairing.isTailnet("192.0.2.1"))
        assertFalse(Pairing.isTailnet("example.com"))
        assertFalse(Pairing.isTailnet("ts.net"))
        assertFalse(Pairing.isTailnet("100.64.0.256"))
    }

    @Test
    fun parsesTheLink() {
        assertEquals(Pairing("100.64.0.7", 5272, token), Pairing.parse("taskdesk://pair?host=100.64.0.7&port=5272&token=$token"))
        assertEquals(Pairing("100.64.0.7", Pairing.DEFAULT_PORT, token), Pairing.parse("  taskdesk://pair?host=100.64.0.7&token=$token\n"))
        assertNull(Pairing.parse("taskdesk://pair?host=192.0.2.1&token=$token"))
        assertNull(Pairing.parse("taskdesk://pair?host=100.64.0.7&token=short"))
        assertNull(Pairing.parse("https://example.com/pair?host=100.64.0.7&token=$token"))
        assertNull(Pairing.parse("not a link"))
    }

    @Test
    fun parsesAJoinCode() {
        val link = "taskdesk://join?control=https%3A%2F%2Fmesh.example.com&target=taskdesk%3A5272&key=abc123def456&token=$token"
        val j = Pairing.parseJoin(link)!!
        assertEquals(Pairing("taskdesk", 5272, token, MeshLink("https://mesh.example.com", "taskdesk:5272")), j.pairing)
        assertEquals("abc123def456", j.key)
        assertEquals("Taskdesk network · taskdesk", j.pairing.baseUrl)
        // The key never shows in a log line.
        assertFalse(j.toString().contains("abc123def456"))
        // Not a pairing link, and a pairing link is no join code.
        assertNull(Pairing.parse(link))
        assertNull(Pairing.parseJoin("taskdesk://pair?host=100.64.0.7&token=$token"))
    }

    @Test
    fun refusesBadJoinCodes() {
        fun j(control: String = "https://mesh.example.com", target: String = "taskdesk:5272", key: String = "k1", t: String = token) =
            Pairing.parseJoin("taskdesk://join?control=${java.net.URLEncoder.encode(control, "UTF-8")}&target=${java.net.URLEncoder.encode(target, "UTF-8")}&key=$key&token=$t")
        assertTrue(j() != null)
        assertNull(j(control = "http://mesh.example.com"))           // control must be TLS
        assertNull(j(control = "https://user@mesh.example.com"))
        assertNull(j(control = "https://mesh.example.com/x?y=1"))
        assertNull(j(target = "taskdesk"))                           // no port
        assertNull(j(target = "taskdesk:0"))
        assertNull(j(target = "evil.example.com/x:5272"))
        assertNull(j(target = "-bad:5272"))
        assertNull(j(key = ""))
        assertNull(j(key = "a%20b"))
        assertNull(j(t = "short"))
        assertNull(Pairing.parseJoin("taskdesk://join?target=taskdesk%3A5272&key=k&token=$token"))
    }

    @Test
    fun knowsAComputerCode() {
        // As scripts/server/mesh.sh --join prints it (a new server's setup, sudo taskdesk-join): no token (#1075).
        val computer = "taskdesk://join?control=https%3A%2F%2F192-0-2-10.sslip.io&target=taskdesk%3A80&key=abc123def456" // gitleaks:allow test value, no real key
        assertNull(Pairing.parseJoin(computer))
        assertTrue(Pairing.isComputerJoin(computer))
        assertTrue(Pairing.isComputerJoin("  $computer\n"))
        assertTrue(Pairing.isComputerJoin("$computer&token="))
        // A phone code, a pairing link or a broken code is none.
        assertFalse(Pairing.isComputerJoin("$computer&token=$token"))
        assertFalse(Pairing.isComputerJoin("taskdesk://pair?host=100.64.0.7&token=$token"))
        assertFalse(Pairing.isComputerJoin("taskdesk://join?control=https%3A%2F%2Fmesh.example.com&target=taskdesk%3A80"))
        assertFalse(Pairing.isComputerJoin("https://join?control=https%3A%2F%2Fmesh.example.com&target=taskdesk%3A80&key=k"))
        assertFalse(Pairing.isComputerJoin("not a link"))
        // Deep-link error text (#1358): full computer-code hint for a computer join link, generic message otherwise.
        assertEquals(Pairing.computerCodeHint(), Pairing.joinLinkError(computer))
        assertEquals("Not a Taskdesk network join code.", Pairing.joinLinkError("taskdesk://join?control=https%3A%2F%2Fmesh.example.com"))
    }
}
