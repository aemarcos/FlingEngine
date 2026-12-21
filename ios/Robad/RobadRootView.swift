import SwiftUI
import WebKit

struct RobadRootView: View {
    @AppStorage("robadBaseURL") private var savedBaseURL = ""
    @State private var baseURLText = ""
    @State private var destinationURL: URL?
    @State private var errorText = ""

    var body: some View {
        Group {
            if let destinationURL {
                RobadWebView(url: destinationURL)
                    .ignoresSafeArea()
                    .id(destinationURL.absoluteString)
                    .overlay(alignment: .topTrailing) {
                        Button {
                            self.destinationURL = nil
                        } label: {
                            Image(systemName: "house.fill")
                                .font(.system(size: 16, weight: .semibold))
                                .foregroundStyle(.white)
                                .padding(12)
                                .background(.black.opacity(0.55), in: Circle())
                        }
                        .padding(.top, 8)
                        .padding(.trailing, 12)
                    }
            } else {
                connectionForm
            }
        }
        .preferredColorScheme(.dark)
        .onAppear {
            if baseURLText.isEmpty { baseURLText = savedBaseURL }
            if let url = normalizedBaseURL(savedBaseURL) {
                destinationURL = url
            }
        }
        .onOpenURL(perform: handleIncomingURL)
    }

    private var connectionForm: some View {
        VStack(spacing: 18) {
            Spacer()
            Image(systemName: "gamecontroller.fill")
                .font(.system(size: 54))
                .foregroundStyle(.cyan)
            Text("Robad")
                .font(.system(size: 34, weight: .bold))
            Text("Conecta con el enlace HTTPS temporal que comparte el anfitrión de la partida.")
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
                .padding(.horizontal, 28)
            TextField("https://servidor.trycloudflare.com", text: $baseURLText)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
                .autocorrectionDisabled()
                .padding(14)
                .background(.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                .padding(.horizontal, 22)
            Button("Conectar con Robad") {
                connect(to: baseURLText)
            }
            .buttonStyle(.borderedProminent)
            .tint(.blue)
            if !errorText.isEmpty {
                Text(errorText)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 24)
            }
            Spacer()
            Text("Robad para iPhone y iPad")
                .font(.caption)
                .foregroundStyle(.secondary)
                .padding(.bottom, 18)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(red: 0.045, green: 0.07, blue: 0.11))
    }

    private func connect(to rawValue: String) {
        guard let url = normalizedBaseURL(rawValue) else {
            errorText = "Escribe un enlace HTTPS válido de Robad."
            return
        }
        savedBaseURL = originString(for: url)
        errorText = ""
        destinationURL = url
    }

    private func handleIncomingURL(_ incoming: URL) {
        guard incoming.scheme?.lowercased() == "robad",
              incoming.host?.lowercased() == "game" else {
            if let url = normalizedBaseURL(incoming.absoluteString) {
                savedBaseURL = originString(for: url)
                destinationURL = url
            }
            return
        }

        guard let components = URLComponents(url: incoming, resolvingAgainstBaseURL: false),
              let baseItem = components.queryItems?.first(where: { $0.name == "api_base" }),
              let baseValue = baseItem.value,
              let baseURL = normalizedBaseURL(baseValue) else {
            errorText = "La invitación no contiene un enlace HTTPS válido."
            return
        }
        let gameId = incoming.pathComponents.last ?? ""
        guard !gameId.isEmpty,
              gameId.range(of: "^[A-Za-z0-9._-]{1,100}$", options: .regularExpression) != nil else {
            errorText = "El identificador de la partida no es válido."
            return
        }
        savedBaseURL = originString(for: baseURL)
        destinationURL = baseURL.appendingPathComponent("game").appendingPathComponent(gameId)
        errorText = ""
    }

    private func normalizedBaseURL(_ rawValue: String) -> URL? {
        let trimmed = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard var components = URLComponents(string: trimmed),
              let scheme = components.scheme?.lowercased(),
              let host = components.host, !host.isEmpty,
              components.user == nil, components.password == nil else { return nil }

        let isSecure = scheme == "https"
        let isLocalHTTP = scheme == "http" &&
            (host == "127.0.0.1" || host.lowercased() == "localhost")
        guard isSecure || isLocalHTTP else { return nil }
        components.path = ""
        components.query = nil
        components.fragment = nil
        return components.url
    }

    private func originString(for url: URL) -> String {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return url.absoluteString
        }
        return components.string ?? url.absoluteString
    }
}

private struct RobadWebView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.allowsBackForwardNavigationGestures = true
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.load(URLRequest(url: url))
        return view
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        guard uiView.url?.absoluteString != url.absoluteString else { return }
        uiView.load(URLRequest(url: url))
    }
}
