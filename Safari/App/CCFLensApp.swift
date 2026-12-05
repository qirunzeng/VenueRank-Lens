import AppKit
import SafariServices
import SwiftUI

@main
struct CCFLensApp: App {
    var body: some Scene {
        WindowGroup {
            SetupView()
        }
        .defaultSize(width: 480, height: 360)
    }
}

private struct SetupView: View {
    private enum ExtensionState {
        case checking, enabled, disabled, unavailable

        var status: LocalizedStringKey {
            switch self {
            case .checking: "正在检查 Safari 扩展状态…"
            case .enabled: "VenueRank Lens 已在 Safari 中启用。"
            case .disabled: "请在 Safari 设置中启用 VenueRank Lens，并允许其访问需要标注的网站。"
            case .unavailable: "暂时无法读取扩展状态。你可以在 Safari 设置中查看。"
            }
        }
    }

    private let extensionIdentifier = "com.qirunzeng.CCFLens.Extension"

    @State private var extensionState: ExtensionState = .checking
    @State private var stateRequest = UUID()
    @State private var guidance: LocalizedStringKey?

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Image(nsImage: NSImage(named: NSImage.applicationIconName) ?? NSImage())
                    .resizable()
                    .scaledToFit()
                    .frame(width: 72, height: 72)
                    .accessibilityHidden(true)

                Text("VenueRank Lens")
                    .font(.largeTitle.bold())

                Text("在 Google Scholar、ACM Digital Library、IEEE Xplore 和 DBLP 的出版物旁显示 CCF 2026、ICORE 2026 和 TH-CPL 2019 等级。")
                    .foregroundStyle(.secondary)

                Text(extensionState.status)
                    .font(.body.weight(.medium))

                Button(extensionState == .disabled ? "在 Safari 中启用" : "打开 Safari 扩展设置") {
                    openExtensionSettings()
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)

                if let guidance {
                    Text(guidance)
                        .foregroundStyle(.secondary)
                }
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: 420)
            .frame(maxWidth: .infinity)
            .padding(24)
        }
        .frame(minWidth: 280, minHeight: 240)
        .task { refreshExtensionState() }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in
            refreshExtensionState()
        }
    }

    private func refreshExtensionState() {
        let request = UUID()
        stateRequest = request
        extensionState = .checking
        SFSafariExtensionManager.getStateOfSafariExtension(withIdentifier: extensionIdentifier) { state, error in
            DispatchQueue.main.async {
                guard stateRequest == request else { return }
                if let state, error == nil {
                    extensionState = state.isEnabled ? .enabled : .disabled
                    if state.isEnabled { guidance = nil }
                } else {
                    extensionState = .unavailable
                }
            }
        }
    }

    private func openExtensionSettings() {
        guidance = nil
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionIdentifier) { error in
            guard error != nil else { return }
            DispatchQueue.main.async {
                openSafariFallback()
            }
        }
    }

    private func openSafariFallback() {
        guidance = "请前往 Safari → 设置 → 扩展，查看 VenueRank Lens 的状态。"
        guard let safariURL = NSWorkspace.shared.urlForApplication(
            withBundleIdentifier: "com.apple.Safari"
        ) else { return }

        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = true
        NSWorkspace.shared.openApplication(at: safariURL, configuration: configuration) { _, _ in }
    }
}
