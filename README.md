# 🕵️‍♂️ Anonymous P2P Chat (WebRTC)

<div align="center">

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=flat-square)](https://github.com/fabjan4u/anonieme-chat/pulls)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-orange.svg?style=flat-square)](https://github.com/fabjan4u/anonieme-chat/issues)
[![WebRTC](https://img.shields.io/badge/WebRTC-P2P-ff69b4?style=flat-square)](https://webrtc.org/)
[![Live Demo](https://img.shields.io/badge/Live-Demo-success?style=flat-square)](https://anonieme-chat.onrender.com/)
[![GitHub Stars](https://img.shields.io/github/stars/fabjan4u/anonieme-chat?style=social)](https://github.com/fabjan4u/anonieme-chat/stargazers)

*(Nederlandse versie hieronder / Dutch version below)*

</div>

> ⭐️ **Support Open-Source Privacy:** If you find this project interesting or useful, please consider giving this repository a **star**! It helps others discover decentralized, private communication tools.

A heavily secured, completely anonymous, and lightning-fast Peer-to-Peer chat application built with WebRTC, React, and Node.js. 

There are no accounts, no phone numbers, and **absolutely zero logs or messages are stored** on any server. 

## 🟢 Live Demo
You can test the application right now using this live instance:
👉 **[https://anonieme-chat.onrender.com/](https://anonieme-chat.onrender.com/)**

*Tip: Open this link on two different devices, agree on a Room Code (like "1234") AND a Secret Password, and click "Secure Connect".*

## 🔒 Hardened Security Features (v2)
This app has undergone a thorough cryptographic and transport-layer overhaul to mitigate the inherent flaws of standard WebRTC apps:

- **Ephemeral ECDH (P-256) + HKDF Signaling Encryption:** Connection data (SDP/ICE) is encrypted locally in your browser using **AES-GCM 256-bit** keys derived from an ephemeral **ECDH P-256** key exchange (authenticated with per-room salted **PBKDF2**). Even if the signaling server is compromised, it cannot execute a silent MITM attack or decrypt past signaling traffic.
- **Opaque Wire Room IDs:** Your human-readable room code is hashed client-side (`SHA-256`) before leaving the browser, so the signaling server never sees the actual room code.
- **Real DTLS-Fingerprint Verification (SAS):** The Short Authentication String (`XXXX-XXXX-XXXX`) is computed directly from both peers' **WebRTC DTLS SHA-256 certificate fingerprints** in the SDP. Comparing this code out-of-band detects any active DTLS MITM attack.
- **Strict IP-Leak Protection (Relay-Only) & Configurable TURN:** Standard STUN servers are stripped out; WebRTC is forced into `relay` mode. Supports self-hosted `coturn` with short-lived HMAC credentials via `/turn-config` (with OpenRelay fallback).
- **WebSocket & HTTP Hardening:** Enforces `trust proxy` for accurate IP rate limiting, per-socket token-bucket rate limits on all Socket.IO events (`join-room`, `key-exchange`, `offer`, `answer`, `ice-candidate`), 64 KB payload caps, strict schema validation, a **2-peer room cap**, restricted CORS, and **Zero Application Logging**.

### ⚠️ Security & Threat Model Disclaimer
*Transparency is crucial in cybersecurity.* While this app employs strong browser-native hardening (ECDH P-256, DTLS-bound SAS, Relay-only WebRTC, WebSocket rate limiting), it is a browser-based project, NOT a replacement for audited protocols like Signal or SimpleX. 
- **Browser limits:** Because this is a web app, users remain vulnerable to JavaScript supply chain attacks if the host server is compromised.
- **Infrastructure metadata:** Even with zero application logging, reverse proxies (e.g. Render) and TURN relays still process network metadata (IP addresses, timing, traffic volume).
- **No Double Ratchet:** DataChannel messages rely on WebRTC's DTLS-SRTP transport encryption rather than per-message Double Ratchet ratcheting.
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
Je kunt de applicatie direct uitproberen via deze live versie:
👉 **[https://anonieme-chat.onrender.com/](https://anonieme-chat.onrender.com/)**

*Tip: Open deze link op twee verschillende apparaten, spreek een Kamer Code (bijv. "123") én een Geheim Wachtwoord af, en druk op "Veilig Verbinden".*

## 🔒 Hardcore Beveiligingsfuncties (v2)
Deze app heeft een grondige cryptografische en transport-upgrade gekregen om de fundamentele zwaktes van normale WebRTC-apps aan te pakken:

- **Ephemeral ECDH (P-256) + HKDF Signaling:** Al het verbindingsverkeer (SDP/ICE) wordt *lokaal in je browser* versleuteld met **AES-GCM 256-bit** via een tijdelijke **ECDH P-256** sleuteluitwisseling (geauthenticeerd met per-room salted **PBKDF2**).
- **Gehashte Kamer-ID's:** Je ingevoerde kamercode wordt lokaal gehasht (`SHA-256`), zodat de signaling-server nooit de leesbare kamercode te zien krijgt.
- **Echte DTLS-Fingerprint Verificatie (SAS):** De getoonde verificatiecode (`XXXX-XXXX-XXXX`) wordt berekend over de daadwerkelijke **WebRTC DTLS SHA-256 certificaat-fingerprints** van beide peers. Zo is een actieve MITM-aanval direct te detecteren.
- **Anti-IP-Lekken (Relay-Only) & Eigen TURN Support:** Publieke STUN-servers zijn uitgeschakeld (`relay`-only). Via `/turn-config` ondersteunt de server een eigen `coturn`-server met kortlevende HMAC-credentials (met OpenRelay als fallback).
- **WebSocket & Backend Hardening:** Voorzien van `trust proxy`, per-socket token-bucket **Rate Limiting** op alle WebSocket-events, 64 KB payload-limieten, strikte schema-validatie, een **limiet van max 2 peers per kamer**, beperkte CORS en **Zero Application Logging**.

### ⚠️ Security & Threat Model Disclaimer
*Eerlijkheid duurt het langst in cybersecurity.* Hoewel deze app zwaar gehard is (ECDH P-256, DTLS-SAS, Relay-only WebRTC, WS rate-limiting), blijft het een web-app en is het GEEN vervanger voor geauditeerde apps als Signal of SimpleX.
- **Browser-limieten:** Als de host-server wordt gehackt en de JavaScript wordt aangepast (supply-chain aanval), kan client-side crypto worden omzeild.
- **Netwerk-metadata:** Ondanks zero application logging verwerken reverse proxies (zoals Render) en TURN-relays altijd netwerk-metadata (IP-adressen, timing en volume).
- **Geen Double Ratchet:** Berichten over het DataChannel leunen op WebRTC's DTLS-SRTP transportencryptie, niet op per-bericht Double Ratchet.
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
