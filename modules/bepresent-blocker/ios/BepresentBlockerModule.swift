import ExpoModulesCore
import FamilyControls
import ManagedSettings
import DeviceActivity
import SwiftUI
import UIKit

/**
 * iOS side of the BepresentBlocker Expo module.
 *
 * Enforcement model (Apple Screen Time APIs):
 * - The user picks apps/categories with [BepresentBlockerModule.presentAppPicker]
 *   (FamilyActivityPicker). Tokens are opaque: JavaScript never sees app names.
 * - `startBlocking` applies a ManagedSettings shield to that stored selection
 *   and schedules a DeviceActivity interval ending at the session end.
 * - A DeviceActivityMonitor extension target (see ios-extensions/ in this
 *   module's README) clears the shield when the interval ends, so the lock
 *   lifts even if the app is closed. Until that extension target is added in
 *   Xcode, JS `stopBlocking` (called on timer completion) clears the shield.
 * - Beast Mode: `stopBlocking` refuses to clear the shield before endsAt.
 *
 * Requires the Family Controls entitlement (com.apple.developer.family-controls)
 * approved for the App ID — declared in app.json `ios.entitlements`.
 */

private let storeName = ManagedSettingsStore.Name("behere.session")
private let activityName = DeviceActivityName("behere.session")
private let selectionKey = "behere.familyActivitySelection"
private let sessionMetaKey = "behere.sessionMeta"

private struct SessionMeta: Codable {
    var id: String
    var mode: String
    var endsAtMs: Double
}

private struct PickerHostView: View {
    @State private var selection: FamilyActivitySelection
    private let onDone: (FamilyActivitySelection) -> Void

    init(initial: FamilyActivitySelection, onDone: @escaping (FamilyActivitySelection) -> Void) {
        _selection = State(initialValue: initial)
        self.onDone = onDone
    }

    var body: some View {
        VStack(alignment: .trailing, spacing: 8) {
            Button("Done") { onDone(selection) }
                .padding(.horizontal, 16)
                .padding(.top, 12)
                .font(.headline)
            FamilyActivityPicker(selection: $selection)
        }
    }
}

final class BepresentBlockerModule: Module {
    private var pendingPickerPromise: Promise?
    private var pickerHost: UIHostingController<PickerHostView>?

    override func definition() -> ModuleDefinition {
        Name("BepresentBlocker")

        AsyncFunction("getStatus") { () -> [String: Any] in
            self.statusMap()
        }

        AsyncFunction("requestAuthorization") { (promise: Promise) in
            // Screen Time authorization is async; resolve the JS promise when done.
            Task {
                do {
                    try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                } catch {
                    // Status below reflects reality (likely .denied); continue to report it.
                }
                promise.resolve(self.statusMap())
            }
        }

        AsyncFunction("presentAppPicker") { (promise: Promise) in
            self.presentAppPicker(promise: promise)
        }

        AsyncFunction("startBlocking") { (session: [String: Any]) -> [String: Any] in
            self.startBlocking(session: session)
        }

        AsyncFunction("stopBlocking") { (sessionId: String, force: Bool) -> [String: Any] in
            self.stopBlocking(sessionId: sessionId, force: force)
        }

        AsyncFunction("getUsageReport") { (_: Int) -> [[String: Any]] in
            // Apple does not expose raw per-app minutes to the main app.
            // Reports are rendered by a DeviceActivityReport extension UI;
            // until that target exists, return an honest empty set (the JS
            // layer labels the source and does not fabricate demo numbers
            // over a native iOS build).
            []
        }

        AsyncFunction("openUsageAccessSettings") { () -> Bool in
            self.openAppSettings()
        }

        AsyncFunction("openAccessibilitySettings") { () -> Bool in
            self.openAppSettings()
        }
    }

    // MARK: - Status

    private func statusMap() -> [String: Any] {
        let authorized = AuthorizationCenter.shared.authorizationStatus == .approved
        let detail = authorized
            ? "Screen Time authorized. Real blocking is available with the selection from Choose apps."
            : "Screen Time not authorized. Tap Request authorization and approve Screen Time access for BeHere."
        return [
            "available": true,
            "platform": "ios",
            "authorized": authorized,
            "usageAccess": authorized,
            "accessibilityEnabled": authorized,
            "detail": detail,
        ]
    }

    // MARK: - Picker

    private func presentAppPicker(promise: Promise) {
        guard let presenter = appContext.utilities?.currentViewController() else {
            promise.resolve(["selectedCount": 0])
            return
        }
        pendingPickerPromise = promise
        let initial = loadSelection()
        let host = UIHostingController(
            rootView: PickerHostView(initial: initial) { [weak self] selection in
                guard let self else { return }
                self.saveSelection(selection)
                let count = selection.applicationTokens.count + selection.categoryTokens.count
                self.pickerHost?.dismiss(animated: true) {
                    self.pendingPickerPromise?.resolve(["selectedCount": count])
                    self.pendingPickerPromise = nil
                    self.pickerHost = nil
                }
            }
        )
        pickerHost = host
        DispatchQueue.main.async { [weak self] in
            guard let self, let host = self.pickerHost else { return }
            host.modalPresentationStyle = .fullScreen
            presenter.present(host, animated: true)
        }
    }

    private func loadSelection() -> FamilyActivitySelection {
        guard let data = UserDefaults.standard.data(forKey: selectionKey),
              let selection = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data)
        else {
            return FamilyActivitySelection()
        }
        return selection
    }

    private func saveSelection(_ selection: FamilyActivitySelection) {
        if let data = try? JSONEncoder().encode(selection) {
            UserDefaults.standard.set(data, forKey: selectionKey)
        }
    }

    // MARK: - Blocking

    private func startBlocking(session: [String: Any]) -> [String: Any] {
        let id = session["id"] as? String ?? ""
        let mode = session["mode"] as? String ?? "focus"
        let endsAtMs = (session["endsAtMs"] as? Double) ?? Double(parseEndsAt(session["endsAt"] as? String))
        guard !id.isEmpty, endsAtMs > 0 else {
            return ["started": false, "detail": "Could not start native blocking: missing session data."]
        }

        let selection = loadSelection()
        let hasSelection = !selection.applicationTokens.isEmpty || !selection.categoryTokens.isEmpty
        guard hasSelection else {
            return [
                "started": false,
                "detail": "No apps chosen yet. Tap “Choose apps (iOS Screen Time picker)” in Sessions, select the apps/categories to shield, then start again.",
            ]
        }

        let store = ManagedSettingsStore(named: storeName)
        store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
        store.shield.applicationCategories = selection.categoryTokens.isEmpty
            ? nil
            : .specific(selection.categoryTokens)

        // Schedule the interval end so the monitor extension can lift the shield.
        let endsAt = Date(timeIntervalSince1970: endsAtMs / 1000)
        let calendar = Calendar.current
        let startComponents = calendar.dateComponents([.hour, .minute, .second], from: Date())
        let endComponents = calendar.dateComponents([.hour, .minute, .second], from: endsAt)
        let schedule = DeviceActivitySchedule(
            intervalStart: startComponents,
            intervalEnd: endComponents,
            repeats: false
        )
        do {
            try DeviceActivityCenter().startMonitoring(activityName, during: schedule, events: [:])
        } catch {
            // Shield is already applied; the extension-side auto-lift may not
            // fire, but JS stopBlocking on completion still clears it.
        }

        let meta = SessionMeta(id: id, mode: mode, endsAtMs: endsAtMs)
        if let data = try? JSONEncoder().encode(meta) {
            UserDefaults.standard.set(data, forKey: sessionMetaKey)
        }

        return ["started": true, "detail": "Native Screen Time shield active for your chosen apps/categories."]
    }

    private func stopBlocking(sessionId: String, force: Bool) -> [String: Any] {
        let nowMs = Date().timeIntervalSince1970 * 1000
        if let data = UserDefaults.standard.data(forKey: sessionMetaKey),
           let meta = try? JSONDecoder().decode(SessionMeta.self, from: data),
           meta.mode == "beast", !force, nowMs < meta.endsAtMs, meta.id == sessionId {
            return [
                "stopped": false,
                "detail": "Beast Mode is locked until the timer ends. Apple Screen Time is enforcing this — ending BeHere does not lift it.",
            ]
        }

        let store = ManagedSettingsStore(named: storeName)
        store.shield.applications = nil
        store.shield.applicationCategories = nil
        DeviceActivityCenter().stopMonitoring([activityName])
        UserDefaults.standard.removeObject(forKey: sessionMetaKey)
        return ["stopped": true, "detail": "Native Screen Time shield removed."]
    }

    private func parseEndsAt(_ iso: String?) -> Int64 {
        guard let iso else { return 0 }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: iso) {
            return Int64(date.timeIntervalSince1970 * 1000)
        }
        formatter.formatOptions = [.withInternetDateTime]
        if let date = formatter.date(from: iso) {
            return Int64(date.timeIntervalSince1970 * 1000)
        }
        return 0
    }

    private func openAppSettings() -> Bool {
        guard let url = URL(string: UIApplication.openSettingsURLString) else { return false }
        DispatchQueue.main.async {
            UIApplication.shared.open(url)
        }
        return true
    }
}
