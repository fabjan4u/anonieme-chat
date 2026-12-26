# 🕵️‍♂️ Anonymous P2P Chat (WebRTC)

<div align="center">

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](https://github.com/fabjan4u/anonieme-chat/pulls)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-orange.svg?style=flat-square)](https://github.com/fabjan4u/anonieme-chat/issues)
[![WebRTC](https://img.shields.io/badge/WebRTC-P2P-ff69b4?style=flat-square)](https://webrtc.org/)
[![Live Demo](https://img.shields.io/badge/Live-Demo-success?style=flat-square)](https://chat.cras-cloud.duckdns.org/)
[![GitHub Stars](https://img.shields.io/github/stars/fabjan4u/anonieme-chat?style=social)](https://github.com/fabjan4u/anonieme-chat/stargazers)

*(Nederlandse versie hieronder / Dutch version below)*

</div>

> ⭐️ **Support Open-Source Privacy:** If you find this project interesting or useful, please consider giving this repository a **star**! It helps others discover decentralized, private communication tools.

A heavily secured, completely anonymous, and lightning-fast Peer-to-Peer chat application built with WebRTC, React, and Node.js. 

There are no accounts, no phone numbers, and **absolutely zero logs or messages are stored** on any server. 

## 🟢 Live Demo
You can test the application right now on the self-hosted zero-log VPS instance:
👉 **[https://chat.cras-cloud.duckdns.org/](https://chat.cras-cloud.duckdns.org/)**

*Tip: Open this link on two different devices, click "Genereer Sterke Code" (or agree on a Room Code & Password), and click "Veilig Verbinden".*

## 🔒 Hardened Security Features (v3)
This app has undergone a thorough cryptographic and infrastructure overhaul to mitigate the inherent flaws of standard WebRTC apps:

- **Per-Message HKDF Symmetric Ratchet (Forward Secrecy):** Above WebRTC's DTLS-SRTP layer, every DataChannel chat message is encrypted with a unique one-time **AES-GCM 256-bit** key derived from an **HKDF-SHA256** chain (`SymmetricRatchet`). Previous chain keys are wiped immediately after each message, and monotonic `msgIndex` binding via AAD blocks replay and reordering attacks.
- **Ephemeral ECDH (P-256) + 310k PBKDF2 Signaling Encryption:** Connection data (SDP/ICE) is encrypted locally using ephemeral **ECDH P-256** keys authenticated with per-room salted **PBKDF2-HMAC-SHA256** (310,000 iterations). Includes a built-in `crypto.getRandomValues` credential generator.
- **Opaque Wire Room IDs:** Your human-readable room code is hashed client-side (`SHA-256`) before leaving the browser, so the signaling server never sees the actual room code.
- **Real DTLS-Fingerprint Verification (SAS):** The Short Authentication String (`XXXX-XXXX-XXXX`) is computed directly from both peers' **WebRTC DTLS SHA-256 certificate fingerprints** in the SDP to detect active DTLS MITM attacks.
- **Self-Hosted `coturn` (Relay-Only) & Anti-SSRF:** Standard STUN servers are stripped out; WebRTC is forced into `relay` mode using short-lived HMAC credentials via `/turn-config`, with `coturn` configured with `no-stdout-log` and strict `denied-peer-ip` rules blocking private/metadata networks.
- **Strict CSP & Zero Access Logs (Caddy + Node.js):** Served behind Caddy with `log { output discard }`, `script-src 'self'`, `style-src 'self'`, `COOP: same-origin`, `Permissions-Policy`, per-socket token-bucket rate limiting, 64 KB payload caps, a **2-peer room cap**, and zero application logging.

### ⚠️ Security & Threat Model Disclaimer
*Transparency is crucial in cybersecurity.* While this app employs strong browser-native and self-hosted hardening, it is a browser-based project, NOT a replacement for audited native apps like Signal or SimpleX.
- **Browser limits:** Because this is a web app, users still trust the host server delivering the JavaScript bundle (mitigated here by self-hosting and strict CSP, but without native signed app stores or hardware enclaves).
- **Network metadata:** Even with zero application/Caddy/coturn logs, OS/network-level state and ISP/VPS routing exist while packets are in flight.
- **Use responsibly:** Do not use this for life-and-death threat models.

## 🚀 Self-Hosting (Deploy)

The easiest way to run this app yourself is via Render. It's 100% free and takes just 2 minutes.
1. Create an account on [Render.com](https://render.com).
2. Create a new **Web Service**.
3. Connect this GitHub repository.
4. Set the following configuration:
   - **Language:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `node index.js`
5. Click Deploy!

## 🤝 Contributing
Contributions, issues, and feature requests are welcome!
1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

# 🕵️‍♂️ Anonieme P2P Chat (Nederlands)

> ⭐️ **Steun dit open-source project:** Vind je dit een toffe of nuttige app? Geef de repo een **ster** op GitHub — daarmee help je meer mensen veilige, anonieme communicatie te ontdekken!

Een zwaar beveiligde, volledig anonieme en snelle Peer-to-Peer chat applicatie. Gebouwd met WebRTC, React, en Node.js. 

Er zijn geen accounts, geen telefoonnummers en er worden **absoluut nul logs of berichten opgeslagen** op een server.

## 🟢 Live Testen
Je kunt de applicatie direct uitproberen op de eigen zero-log VPS-instantie:
👉 **[https://chat.cras-cloud.duckdns.org/](https://chat.cras-cloud.duckdns.org/)**

*Tip: Open deze link op twee verschillende apparaten, klik op "Genereer Sterke Code" (of spreek zelf een code & wachtwoord af), en druk op "Veilig Verbinden".*

## 🔒 Hardcore Beveiligingsfuncties (v3)
Deze app heeft een grondige cryptografische en infrastructuur-upgrade gekregen:

- **Per-Bericht HKDF Symmetric Ratchet (Forward Secrecy):** Bovenop WebRTC DTLS-SRTP wordt elk chatbericht versleuteld met een eenmalige **AES-GCM 256-bit** sleutel uit een **HKDF-SHA256** ratchet-keten. Oude ketensleutels worden direct gewist en `msgIndex` wordt als AAD meegehasht tegen replay-aanvallen.
- **Ephemeral ECDH (P-256) + 310k PBKDF2:** Signaling-verkeer wordt versleuteld via tijdelijke **ECDH P-256** sleutels (geauthenticeerd met per-room salted **PBKDF2-HMAC-SHA256**, 310.000 iteraties), inclusief ingebouwde `crypto.getRandomValues` wachtwoordgenerator.
- **Gehashte Kamer-ID's & Echte DTLS SAS:** Kamercodes worden lokaal gehasht (`SHA-256`) en de verificatiecode (`XXXX-XXXX-XXXX`) wordt berekend over de echte **WebRTC DTLS SHA-256 certificaat-fingerprints** van beide peers.
- **Eigen `coturn` TURN-server (Relay-Only) & Anti-SSRF:** Publieke STUN-servers zijn uitgeschakeld (`relay`-only). Via `/turn-config` draait een eigen `coturn`-server met kortlevende HMAC-credentials, `no-stdout-log` en `denied-peer-ip` blokkades tegen SSRF.
- **Strikte CSP & Zero Access Logs (Caddy + Node.js):** Gehost achter Caddy met `log { output discard }`, `script-src 'self'`, `style-src 'self'`, `COOP: same-origin`, per-socket token-bucket rate limiting, 64 KB payload-limieten en **max 2 peers per kamer**.

### ⚠️ Security & Threat Model Disclaimer
*Eerlijkheid duurt het langst in cybersecurity.* Hoewel deze app zwaar gehard is, blijft het een web-app en is het GEEN vervanger voor geauditeerde native apps als Signal of SimpleX.
- **Browser-limieten:** Als web-app vertrouw je nog steeds op de host-server die de JavaScript-bundel levert (wel gemitigeerd door self-hosting en strikte CSP, maar zonder native hardware-enclaves).
- **Netwerk-metadata:** Ondanks zero-logging op applicatie-, Caddy- en coturn-niveau bestaat er tijdens actieve verbindingen altijd netwerkverkeer op OS-/ISP-niveau.
- Gebruik het voor privacy en anonieme chats, maar niet voor levensbedreigende situaties.

## 🚀 Zelf hosten (Deploy)

De makkelijkste manier om deze app zelf te draaien is via Render. Het is 100% gratis en kost slechts 2 minuten.
1. Maak een account op [Render.com](https://render.com).
2. Maak een nieuwe **Web Service** aan.
3. Koppel deze GitHub repository.
4. Stel de volgende configuratie in:
   - **Language:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `node index.js`
5. Klik op Deploy! Je krijgt nu een unieke link die je met iedereen kunt delen.

## 🤝 Meewerken & Bijdragen
Vind je dit een gaaf project en wil je helpen bouwen? Bijdragen zijn van harte welkom!
1. Fork het project naar je eigen GitHub
2. Maak een nieuwe feature-branch (`git checkout -b feature/MooieFeature`)
3. Commit je wijzigingen (`git commit -m 'MooieFeature toegevoegd'`)
4. Push naar je branch (`git push origin feature/MooieFeature`)
5. Open een Pull Request!
