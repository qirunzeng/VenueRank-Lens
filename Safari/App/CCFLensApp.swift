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
    }

    private let extensionIdentifier = "com.qirunzeng.CCFLens.Extension"

    @Environment(\.locale) private var locale
    @State private var extensionState: ExtensionState = .checking
    @State private var stateRequest = UUID()
    @State private var showManualSteps = false

    private var chinese: Bool { locale.language.languageCode?.identifier == "zh" }

    private var status: String {
        switch extensionState {
        case .checking:
            chinese ? "正在检查 Safari 扩展状态…" : "Checking the Safari extension…"
        case .enabled:
            chinese ? "扩展已启用。如果没有看到等级，请允许扩展访问该网站并刷新页面。"
                : "The extension is on. If rankings don’t appear, allow access to the site and reload the page."
        case .disabled:
            chinese ? "请在 Safari 设置中启用 VenueRank Lens，并允许它访问需要标注的网站。"
                : "Turn on VenueRank Lens in Safari Settings and allow access to the sites you use."
        case .unavailable:
            chinese ? "暂时无法读取扩展状态。请在 Safari 设置中查看。"
                : "Can’t read the extension status. Check Safari Settings."
        }
    }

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

                Text(chinese
                    ? "在 Google Scholar、ACM Digital Library、IEEE Xplore 和 DBLP 上查看 CCF 2026、ICORE 2026 和 TH-CPL 2019 等级。"
                    : "See CCF 2026, ICORE 2026, and TH-CPL 2019 rankings on Google Scholar, ACM Digital Library, IEEE Xplore, and DBLP.")
                    .foregroundStyle(.secondary)

                Text(status)
                    .font(.body.weight(.medium))

                Button(chinese ? "打开 Safari 扩展设置" : "Open Safari Extension Settings") {
                    openExtensionSettings()
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)

                if showManualSteps {
                    Text(chinese
                        ? "请前往 Safari → 设置 → 扩展，选择 VenueRank Lens。"
                        : "In Safari, choose Settings → Extensions, then select VenueRank Lens.")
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
                } else {
                    extensionState = .unavailable
                }
            }
        }
    }

    private func openExtensionSettings() {
        showManualSteps = false
        SFSafariApplication.showPreferencesForExtension(withIdentifier: extensionIdentifier) { error in
            guard error != nil else { return }
            DispatchQueue.main.async {
                openSafariFallback()
            }
        }
    }

    private func openSafariFallback() {
        showManualSteps = true
        guard let safariURL = NSWorkspace.shared.urlForApplication(
            withBundleIdentifier: "com.apple.Safari"
        ) else { return }

        let configuration = NSWorkspace.OpenConfiguration()
        configuration.activates = true
        NSWorkspace.shared.openApplication(at: safariURL, configuration: configuration) { _, _ in }
    }
}
