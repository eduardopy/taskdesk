import SwiftUI
import UIKit
import UserNotifications

/// Push notifications: when a task lands in Needs input (a question, a done card, an error, a reminder),
/// Taskdesk sends a notification over Apple's push service (server/push.ts). A tap opens the task.
@MainActor
final class Push: NSObject, ObservableObject {
    static let shared = Push()

    /// The task a tapped notification wants open (TaskListView opens it and sets this back to nil).
    @Published var openTask: String?
    /// A tap on a "login needs you" notification: open Logins.
    @Published var openLogins = false
    /// A tap on a protected-account request: open Protected accounts.
    @Published var openVault = false
    /// The request whose approval starts at once (Face ID) when Protected opens: the "Approve with Face ID" button of
    /// a task's approval card (ApprovalsCard). Taken (set back to nil) by the row that starts it.
    @Published var approveNow: String?
    /// A tap on a Mac guard request: open Settings › Your Mac.
    @Published var openMac = false
    /// A tap on a to-do reminder: open the To-dos list.
    @Published var openTodos = false
    /// A priority task's card came in while the app is open (`priority: true` in the push): the list loads again at
    /// once and shows its in-app heads-up instead of the system banner (TaskListView, PriorityHeadsUp).
    @Published var priorityCard: String?
    @Published private(set) var permission: UNAuthorizationStatus = .notDetermined
    /// nil until the server answered; false: neither an Apple push key (TASKDESK_APNS_*) nor the push relay reaches this phone.
    @Published private(set) var serverReady: Bool?
    @Published private(set) var problem: String?
    /// This build was signed without the push entitlement (a free Apple team, or `TASKDESK_PUSH=off` in
    /// scripts/mobile-install.sh): no notifications, everything else works. Open the app to see what needs you.
    @Published private(set) var buildHasNoPush = false
    private var token: String?
    private var sentFor: String?
    /// This iPhone's own switch (Settings › Notifications): off, Taskdesk sends it nothing (server/push.ts `muted`).
    @Published private(set) var enabled: Bool = UserDefaults.standard.object(forKey: Push.enabledKey) as? Bool ?? true
    private static let enabledKey = "pushEnabled"

    /// The kinds of notifications, as server/push.ts `NOTIFY_KINDS` names them. Each can be turned off on its own.
    struct Kind: Identifiable { let id: String; let title: String; let detail: String }
    static var kinds: [Kind] { [
        Kind(id: "question", title: tr("Questions"), detail: tr("A task asks you something or waits for your reply")),
        Kind(id: "approval", title: tr("Approvals"), detail: tr("Face ID requests: protected accounts, your computer, logins, cards, SMS codes, passkeys")),
        Kind(id: "done", title: tr("Done"), detail: tr("A task finished and shows its result")),
        Kind(id: "problem", title: tr("Errors and limits"), detail: tr("A task stopped with an error or hit a usage limit")),
        Kind(id: "reminder", title: tr("Back from Later"), detail: tr("A task you put away comes back")),
        Kind(id: "todo", title: tr("To-do reminders"), detail: tr("A reminder you set on a to-do")),
        Kind(id: "account", title: tr("Logins and handovers"), detail: tr("A login or connector broke, a Bot is handed over to you")),
    ] }
    /// The kinds this iPhone does not want (server/push.ts `off`). Empty: every kind comes.
    @Published private(set) var off: Set<String> = Set(UserDefaults.standard.stringArray(forKey: Push.offKey) ?? [])
    private static let offKey = "pushOff"

    /// Each time the app opens: ask once, then register (the device token can change).
    func start() {
        let center = UNUserNotificationCenter.current()
        center.setNotificationCategories(Self.categories)
        // Simulator walkthroughs, CI screenshots (-demoPair) and unit tests (the app hosts them): no permission alert,
        // which would stay over every later launch on that simulator.
        if UserDefaults.standard.string(forKey: "demoPair") != nil || ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil {
            Task { await refreshPermission() }; return
        }
        center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            Task { @MainActor in
                await self.refreshPermission()
                if granted { UIApplication.shared.registerForRemoteNotifications() }
            }
        }
    }

    func refreshPermission() async {
        permission = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }

    func didRegister(_ data: Data) {
        token = data.map { String(format: "%02x", $0) }.joined()
        problem = nil
        Task { await send() }
    }

    func didFail(_ error: Error) {
        // iOS says so with "no valid 'aps-environment' entitlement" (NSCocoaErrorDomain 3000).
        let e = error as NSError
        if (e.domain == NSCocoaErrorDomain && e.code == 3000) || e.localizedDescription.contains("aps-environment") {
            buildHasNoPush = true
            problem = nil
        } else {
            problem = error.localizedDescription
        }
    }

    /// Tells the paired Taskdesk this device's token (again after a new pairing).
    func send(force: Bool = false) async {
        guard let token, let pairing = Pairing.load() else { return }
        let key = "\(pairing.host):\(pairing.port):\(token):\(enabled):\(off.sorted().joined(separator: ","))"
        if sentFor == key && !force { return }
        var body: [String: Any] = ["token": token, "env": Self.environment, "name": UIDevice.current.name, "muted": !enabled, "off": off.sorted()]
        // The bundle and this phone's sealing key: a server without Apple's key for this bundle sends through the
        // Taskdesk push relay, end to end encrypted (PushSeal.swift, server/pushrelay.ts).
        if let bundle = Bundle.main.bundleIdentifier { body["bundle"] = bundle }
        if let key = PushSeal.keyForServer() { body["key"] = key }
        let api = API(pairing: pairing)
        guard (try? await api.ready()) != nil, let r = api.request("/api/push", method: "POST", body: body) else { return }
        do {
            let (data, resp) = try await URLSession.shared.data(for: r)
            guard (resp as? HTTPURLResponse)?.statusCode == 200 else { return }
            sentFor = key
            serverReady = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["configured"] as? Bool
        } catch {
            // offline: the next start tries again
        }
    }

    /// The switch: off tells the server to send this iPhone nothing; on registers again (and asks iOS first when it
    /// never did). Kept when the server is not reachable now: the next start sends it.
    func setEnabled(_ on: Bool) async {
        enabled = on
        UserDefaults.standard.set(on, forKey: Self.enabledKey)
        if on && permission == .notDetermined { start() }
        await send(force: true)
    }

    /// One kind on or off (Settings › Notifications). Kept when the server is not reachable now: the next start sends it.
    func setKind(_ id: String, on: Bool) async {
        if on { off.remove(id) } else { off.insert(id) }
        UserDefaults.standard.set(off.sorted(), forKey: Self.offKey)
        await send(force: true)
    }

    /// Before unpairing: the old Taskdesk stops sending to this device.
    /// The returned task ends when the server was told (or could not be): the Taskdesk network's node stays up until then.
    @discardableResult
    func forget(_ pairing: Pairing) -> Task<Void, Never>? {
        defer { PushSeal.forget() } // the next server gets a new sealing key
        let api = API(pairing: pairing)
        guard let token, let r = api.request("/api/push/remove", method: "POST", body: ["token": token]) else { return nil }
        sentFor = nil
        serverReady = nil
        return Task { _ = try? await URLSession.shared.data(for: api.fresh(r)) }
    }

    /// The app came to the front: every request that waits for a decision pops up at once (ApprovalPrompt.swift), also
    /// when its notification was missed or swiped away. Paired, but the Mac's logins key is not added yet: Your Mac
    /// asks for Face ID once (MacView.swift addMacLogins).
    func checkVault() async {
        await ApprovalCenter.shared.refresh(force: true)
        // The answer that read just got (one request, not a second one here).
        guard ApprovalCenter.shared.shown.isEmpty, let data = ApprovalCenter.shared.vault,
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
        let logins = o["logins"] as? [String: Any]
        if logins?["macToAdd"] is [String: Any] && MacGuardKey.pairedLoginsKey != nil { openMac = true }
    }

    /// A test notification to this person's phones. Returns what to show.
    func test() async -> String {
        await send(force: true)
        guard let pairing = Pairing.load() else { return tr("Not connected.") }
        let api = API(pairing: pairing)
        try? await api.ready()
        guard let r = api.request("/api/push/test", method: "POST", body: [:]) else { return tr("Not connected.") }
        guard let reply = try? await URLSession.shared.data(for: r),
              let o = try? JSONSerialization.jsonObject(with: reply.0) as? [String: Any] else { return tr("Taskdesk is not reachable.") }
        if o["configured"] as? Bool == false { return tr("Taskdesk cannot reach this phone: no Apple push key and no push relay. On the server: sudo ./scripts/push-key.sh, or leave TASKDESK_PUSH_RELAY on.") }
        let sent = o["sent"] as? Int ?? 0
        return sent > 0 ? tr("Sent. It arrives in a few seconds.") : tr("Not sent: no device registered or Apple refused it. See the Taskdesk log.")
    }

    // MARK: Buttons on a notification (long press): answer without opening the app

    static let answerAction = "td.answer", replyAction = "td.reply", remindAction = "td.remind", archiveAction = "td.archive"

    /// The same category names as categoryOf() in server/push.ts. Made at each start, in the app's language.
    static var categories: Set<UNNotificationCategory> {
        let answer = UNNotificationAction(identifier: answerAction, title: tr("Send the recommended answer"), options: [], icon: UNNotificationActionIcon(systemImageName: "checkmark"))
        let reply = UNTextInputNotificationAction(identifier: replyAction, title: tr("Reply"), options: [], icon: UNNotificationActionIcon(systemImageName: "arrowshape.turn.up.left"), textInputButtonTitle: tr("Send"), textInputPlaceholder: tr("Your answer"))
        let remind = UNNotificationAction(identifier: remindAction, title: tr("Remind in 1 hour"), options: [], icon: UNNotificationActionIcon(systemImageName: "clock"))
        let archive = UNNotificationAction(identifier: archiveAction, title: tr("Archive##verb"), options: [.destructive], icon: UNNotificationActionIcon(systemImageName: "archivebox"))
        return [
            UNNotificationCategory(identifier: "td-ask-option", actions: [answer, reply, remind], intentIdentifiers: []),
            UNNotificationCategory(identifier: "td-done", actions: [reply, remind, archive], intentIdentifiers: []),
            UNNotificationCategory(identifier: "td-task", actions: [reply, remind], intentIdentifiers: []),
        ]
    }

    /// Runs a notification button against the paired Taskdesk (the app may only be woken in the background for it).
    nonisolated static func perform(_ action: String, info: [AnyHashable: Any], text: String?) async {
        guard let id = info["taskId"] as? String, let pairing = Pairing.load() else { return }
        var api = API(pairing: pairing)
        api.direct = true
        let askId = info["askId"] as? String
        do {
            switch action {
            case answerAction:
                guard let answer = info["answer"] as? String else { return }
                try await api.reply(id, text: answer, askId: askId)
            case replyAction:
                let t = (text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                guard !t.isEmpty else { return }
                try await api.reply(id, text: t, askId: askId)
            case remindAction:
                try await api.action(id, "remind", body: ["until": remindIn(hours: 1)])
            case archiveAction:
                try await api.action(id, "archive")
            default:
                return
            }
            await clear([id])
            await stopNetInBackground()
        } catch {
            await stopNetInBackground()
            // Not sent: say so, so the answer is not silently lost (a tap opens the task).
            let c = UNMutableNotificationContent()
            c.title = tr("Not sent")
            c.body = tr("Taskdesk was not reachable. Open the task to answer.")
            c.userInfo = ["taskId": id]
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "failed-\(id)", content: c, trigger: nil))
        }
    }

    /// A button run while the app stays in the background started the Taskdesk network's node: end it again.
    private nonisolated static func stopNetInBackground() async {
        await MainActor.run { if UIApplication.shared.applicationState == .background { MeshNet.stop() } }
    }

    // MARK: Take back notifications of tasks that no longer wait

    /// Removes the notifications of these tasks from the list (answered elsewhere, archived, reminded).
    nonisolated static func clear(_ taskIds: [String]) async {
        let center = UNUserNotificationCenter.current()
        let ids = Set(taskIds)
        let stale = await center.deliveredNotifications().filter { ($0.request.content.userInfo["taskId"] as? String).map(ids.contains) ?? false }
        if !stale.isEmpty { center.removeDeliveredNotifications(withIdentifiers: stale.map(\.request.identifier)) }
    }

    /// After each list refresh: every notification of a task that no longer waits goes.
    nonisolated static func prune(waiting: Set<String>) async {
        let center = UNUserNotificationCenter.current()
        // Only older ones: a list fetched just before the task came back could else take a brand-new notification.
        let before = Date().addingTimeInterval(-20)
        let stale = await center.deliveredNotifications().filter { n in
            guard let id = n.request.content.userInfo["taskId"] as? String, n.date < before else { return false }
            return !waiting.contains(id)
        }
        if !stale.isEmpty { center.removeDeliveredNotifications(withIdentifiers: stale.map(\.request.identifier)) }
    }

    /// The push environment of this build: development for builds from Xcode, production for TestFlight and the App Store.
    static let environment: String = {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let raw = try? Data(contentsOf: url), let text = String(data: raw, encoding: .isoLatin1),
              let range = text.range(of: #"<key>aps-environment</key>\s*<string>([a-z]+)</string>"#, options: .regularExpression)
        else { return "production" } // no profile inside: an App Store build
        return text[range].contains("production") ? "production" : "development"
    }()
}

extension Push: UNUserNotificationCenterDelegate {
    /// The app is open: still show it, unless that task is on screen anyway.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        // A request for an approval while the app is open: the approval popup opens at once, no banner needed.
        let open = PushSeal.opened(notification.request.content.userInfo)["open"] as? String
        if open == "vault" || open == "mac" {
            await ApprovalCenter.shared.refresh(force: true)
            return [.list]
        }
        // A priority task's card: the app's own heads-up shows it (not while that task is open), with a sound.
        let info = PushSeal.opened(notification.request.content.userInfo)
        if info["priority"] as? Bool == true, let id = info["taskId"] as? String {
            await MainActor.run { Push.shared.priorityCard = id }
            return [.list, .sound]
        }
        return [.banner, .list, .sound]
    }

    /// The completion-handler form on purpose, not `async`: iOS calls the completion of the `async` form on the thread
    /// where it returns, which for a nonisolated method is a background thread, and UIKit's snapshot update after a tap
    /// then asserts there and the app crashes (TestFlight crash in `userNotificationCenter(_:didReceive:)`). The work
    /// runs as before; the completion goes back to the main thread.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler completionHandler: @escaping () -> Void) {
        let info = PushSeal.opened(response.notification.request.content.userInfo)
        let action = response.actionIdentifier
        let text = (response as? UNTextInputNotificationResponse)?.userText
        Task {
            await Push.handleTap(action: action, info: info, text: text)
            await MainActor.run { completionHandler() }
        }
    }

    /// What a tap on a notification (or one of its buttons) does.
    private nonisolated static func handleTap(action: String, info: [AnyHashable: Any], text: String?) async {
        if action != UNNotificationDefaultActionIdentifier && action != UNNotificationDismissActionIdentifier {
            await Push.perform(action, info: info, text: text)
            return
        }
        // A computer that asks to be paired (grant "pair-<id>", server macchannel.ts): Your computer, where Allow decides.
        if info["open"] as? String == "mac", (info["grant"] as? String)?.hasPrefix("pair-") == true {
            await MainActor.run { Push.shared.openMac = true }
            return
        }
        if ["vault", "mac"].contains(info["open"] as? String) {
            await Push.shared.checkVault()
            return
        }
        if info["open"] as? String == "todos" {
            await MainActor.run { Push.shared.openTodos = true }
            return
        }
        if info["open"] as? String == "logins" {
            await MainActor.run { Push.shared.openLogins = true }
            return
        }
        guard let id = info["taskId"] as? String else { return }
        await MainActor.run { Push.shared.openTask = id }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = Push.shared
        BackgroundRefresh.register()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in Push.shared.didRegister(deviceToken) }
    }

    /// A push that wakes the app (server push.ts): a silent one (retractTask: a task no longer waits, so its
    /// notification goes and the badge is set) or a notification with content-available. Either way the app loads
    /// the newest list in the background (Store.backgroundRefresh), so it opens on a current list.
    func application(_ application: UIApplication, didReceiveRemoteNotification sealedInfo: [AnyHashable: Any]) async -> UIBackgroundFetchResult {
        let userInfo = PushSeal.opened(sealedInfo) // through the push relay: sealed (PushSeal.swift)
        if let ids = userInfo["clear"] as? [String] {
            await Push.clear(ids)
            if let badge = userInfo["badge"] as? Int { try? await UNUserNotificationCenter.current().setBadgeCount(badge) }
        }
        let loaded = await Task { @MainActor in await (Store.live ?? Store()).backgroundRefresh() }.value
        return loaded ? .newData : (userInfo["clear"] != nil ? .newData : .noData)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in Push.shared.didFail(error) }
    }

    /// iPhone: portrait, except while the media viewer is open (Orientation). iPad: every way.
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        if UIDevice.current.userInterfaceIdiom == .pad { return .all }
        return MainActor.assumeIsolated { Orientation.landscapeAllowed } ? .allButUpsideDown : .portrait
    }
}
