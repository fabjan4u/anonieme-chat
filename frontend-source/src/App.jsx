import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  deriveWireRoomId,
  deriveRoomSalt,
  deriveAuthKey,
  generateEphemeralKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSessionKeys,
  encryptWithKey,
  decryptWithKey,
  generateDtlsSas,
  generateSecureCredentials,
} from './crypto';
import './App.css';

const SIGNALING_URL = '/';

const FALLBACK_ICE_CONFIG = {
  iceTransportPolicy: 'relay',
  iceServers: [
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

function App() {
  const [roomId, setRoomId] = useState('');
  const [password, setPassword] = useState('');
  const [sessionCode, setSessionCode] = useState('');
  const [status, setStatus] = useState('Niet verbonden');
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  const socketRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const dataChannelRef = useRef(null);
  const iceConfigRef = useRef(FALLBACK_ICE_CONFIG);

  const wireRoomIdRef = useRef('');
  const humanRoomIdRef = useRef('');
  const roomSaltRef = useRef(null);
  const authKeyRef = useRef(null);
  const keyPairRef = useRef(null);
  const sessionKeyRef = useRef(null);
  const ratchetRef = useRef(null);
  const isInitiatorRef = useRef(false);
  const pendingCandidatesRef = useRef([]);

  const cleanupSession = (nextStatus = 'Niet verbonden') => {
    if (ratchetRef.current) {
      ratchetRef.current.destroy();
      ratchetRef.current = null;
    }
    if (dataChannelRef.current) {
      dataChannelRef.current.close();
      dataChannelRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    wireRoomIdRef.current = '';
    humanRoomIdRef.current = '';
    roomSaltRef.current = null;
    authKeyRef.current = null;
    keyPairRef.current = null;
    sessionKeyRef.current = null;
    isInitiatorRef.current = false;
    pendingCandidatesRef.current = [];
    setSessionCode('');
    setMessages([]);
    setIsConnected(false);
    setIsConnecting(false);
    setStatus(nextStatus);
  };

  useEffect(() => {
    return () => {
      cleanupSession('Niet verbonden');
    };
  }, []);

  const flushPendingCandidates = async (pc) => {
    while (pendingCandidatesRef.current.length > 0) {
      const candidate = pendingCandidatesRef.current.shift();
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Negeer ongeldige/verlate ICE-kandidaten
      }
    }
  };

  const handleConnect = async () => {
    const trimmedRoom = roomId.trim();
    if (!trimmedRoom || !password) {
      alert('Vul een koppelcode én wachtwoord in');
      return;
    }

    setIsConnecting(true);
    setStatus('Sleutels voorbereiden...');

    try {
      const [wireId, salt, keyPair] = await Promise.all([
        deriveWireRoomId(trimmedRoom, password),
        deriveRoomSalt(trimmedRoom),
        generateEphemeralKeyPair(),
      ]);
      const authKey = await deriveAuthKey(password, salt);

      wireRoomIdRef.current = wireId;
      humanRoomIdRef.current = trimmedRoom;
      roomSaltRef.current = salt;
      authKeyRef.current = authKey;
      keyPairRef.current = keyPair;
      sessionKeyRef.current = null;
      isInitiatorRef.current = false;
      pendingCandidatesRef.current = [];

      // Wis plaintext wachtwoord uit React-state zodra sleutels zijn afgeleid
      setPassword('');

      try {
        const res = await fetch('/turn-config', { cache: 'no-store' });
        if (res.ok) {
          iceConfigRef.current = await res.json();
        }
      } catch {
        iceConfigRef.current = FALLBACK_ICE_CONFIG;
      }

      setStatus('Verbinden met server...');
      const socket = io(SIGNALING_URL, { transports: ['websocket'] });
      socketRef.current = socket;

      socket.on('connect', () => {
        setStatus('Verbonden met server, wachten op peer...');
        socket.emit('join-room', wireRoomIdRef.current);
      });

      socket.on('room-full', () => {
        cleanupSession('Fout: Kamer is vol (max 2 personen)');
      });

      socket.on('rate-limited', () => {
        setStatus('Te veel verzoeken, wacht even...');
      });

      socket.on('server-busy', () => {
        cleanupSession('Server is tijdelijk bezet, probeer later opnieuw');
      });

      socket.on('user-joined', async () => {
        isInitiatorRef.current = true;
        setStatus('Peer gevonden, ECDH sleuteluitwisseling...');
        try {
          const pubJwk = await exportPublicKey(keyPairRef.current.publicKey);
          const payload = await encryptWithKey(pubJwk, authKeyRef.current);
          socket.emit('key-exchange', { roomId: wireRoomIdRef.current, payload });
        } catch {
          setStatus('Fout bij sleuteluitwisseling');
        }
      });

      socket.on('key-exchange', async (data) => {
        try {
          const peerJwk = await decryptWithKey(data.payload, authKeyRef.current);
          const peerPublicKey = await importPublicKey(peerJwk);
          const { sessionKey, ratchet } = await deriveSessionKeys(
            keyPairRef.current.privateKey,
            peerPublicKey,
            roomSaltRef.current,
            isInitiatorRef.current
          );
          sessionKeyRef.current = sessionKey;
          ratchetRef.current = ratchet;

          if (!isInitiatorRef.current) {
            const myPubJwk = await exportPublicKey(keyPairRef.current.publicKey);
            const payload = await encryptWithKey(myPubJwk, authKeyRef.current);
            socket.emit('key-exchange', { roomId: wireRoomIdRef.current, payload });
            setStatus('Sleutels afgestemd, wachten op offer...');
          } else {
            setStatus('Sleutels afgestemd, WebRTC opzetten...');
            await createOffer();
          }
        } catch {
          setStatus('Fout: Wachtwoord komt niet overeen');
        }
      });

      socket.on('offer', async (data) => {
        if (!sessionKeyRef.current) return;
        setStatus('Verbinding (offer) accepteren...');
        try {
          const offer = await decryptWithKey(data.offer, sessionKeyRef.current);
          await handleOffer(offer);
        } catch {
          setStatus('Fout: Sleutel of offer ongeldig');
        }
      });

      socket.on('answer', async (data) => {
        if (!sessionKeyRef.current) return;
        setStatus('Verbinding (answer) afronden...');
        try {
          const answer = await decryptWithKey(data.answer, sessionKeyRef.current);
          await handleAnswer(answer);
        } catch {
          setStatus('Fout: Sleutel of answer ongeldig');
        }
      });

      socket.on('ice-candidate', async (data) => {
        if (!sessionKeyRef.current) return;
        try {
          const candidate = await decryptWithKey(data.candidate, sessionKeyRef.current);
          const pc = peerConnectionRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            pendingCandidatesRef.current.push(candidate);
          }
        } catch {
          // Negeer niet-ontsleutelbare of ongeldige kandidaat
        }
      });
    } catch {
      cleanupSession('Fout bij initialiseren van encryptie');
    }
  };

  const createPeerConnection = () => {
    const pc = new RTCPeerConnection(iceConfigRef.current);

    pc.onicecandidate = async (event) => {
      if (event.candidate && sessionKeyRef.current && socketRef.current) {
        try {
          const encryptedCandidate = await encryptWithKey(event.candidate, sessionKeyRef.current);
          socketRef.current.emit('ice-candidate', {
            candidate: encryptedCandidate,
            roomId: wireRoomIdRef.current,
          });
        } catch {
          // Negeer encryptiefout bij sluitende verbinding
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setStatus('P2P Verbonden!');
        setIsConnected(true);
        setIsConnecting(false);
      } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        setStatus('Verbinding verbroken');
        setIsConnected(false);
        setIsConnecting(false);
      }
    };

    pc.ondatachannel = (event) => {
      dataChannelRef.current = event.channel;
      setupDataChannel();
    };

    peerConnectionRef.current = pc;
    return pc;
  };

  const setupDataChannel = () => {
    const dc = dataChannelRef.current;
    dc.onopen = () => {
      setStatus('P2P Verbonden!');
      setIsConnected(true);
      setIsConnecting(false);
    };
    dc.onclose = () => {
      setStatus('Verbinding verbroken');
      setIsConnected(false);
    };
    dc.onmessage = async (event) => {
      if (!ratchetRef.current) return;
      try {
        const packet = JSON.parse(event.data);
        const text = await ratchetRef.current.decryptMessage(packet);
        setMessages((prev) => [...prev, { text, isMe: false }]);
      } catch {
        setStatus('Waarschuwing: ongeldig of gemanipuleerd bericht genegeerd');
      }
    };
  };

  const createOffer = async () => {
    const pc = createPeerConnection();
    dataChannelRef.current = pc.createDataChannel('chat');
    setupDataChannel();

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    const encryptedOffer = await encryptWithKey(offer, sessionKeyRef.current);
    socketRef.current.emit('offer', { offer: encryptedOffer, roomId: wireRoomIdRef.current });
  };

  const handleOffer = async (offer) => {
    const pc = createPeerConnection();
    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    const sas = await generateDtlsSas(
      pc.localDescription.sdp,
      pc.remoteDescription.sdp,
      humanRoomIdRef.current
    );
    if (sas) setSessionCode(sas);

    await flushPendingCandidates(pc);

    const encryptedAnswer = await encryptWithKey(answer, sessionKeyRef.current);
    socketRef.current.emit('answer', { answer: encryptedAnswer, roomId: wireRoomIdRef.current });
  };

  const handleAnswer = async (answer) => {
    const pc = peerConnectionRef.current;
    await pc.setRemoteDescription(new RTCSessionDescription(answer));

    const sas = await generateDtlsSas(
      pc.localDescription.sdp,
      pc.remoteDescription.sdp,
      humanRoomIdRef.current
    );
    if (sas) setSessionCode(sas);

    await flushPendingCandidates(pc);
  };

  const handleSend = async () => {
    if (
      inputText.trim() &&
      isConnected &&
      dataChannelRef.current?.readyState === 'open' &&
      ratchetRef.current
    ) {
      const text = inputText;
      setInputText('');
      const packet = await ratchetRef.current.encryptMessage(text);
      dataChannelRef.current.send(JSON.stringify(packet));
      setMessages((prev) => [...prev, { text, isMe: true }]);
    }
  };

  const handleGenerateCredentials = () => {
    const creds = generateSecureCredentials();
    setRoomId(creds.roomId);
    setPassword(creds.password);
  };

  return (
    <div className="App">
      <header className="header">
        <div className="header-top">
          <h1>Anonieme Chat</h1>
          {(isConnected || isConnecting) && (
            <button
              onClick={() => cleanupSession('Verbinding handmatig verbroken')}
              className="btn-disconnect"
            >
              Verbreek
            </button>
          )}
        </div>
        <p className="status">{status}</p>
        {isConnected && sessionCode && (
          <div
            className="session-code"
            title="DTLS-fingerprint verificatiecode: vergelijk deze met je chatpartner om een actieve MITM uit te sluiten"
          >
            🔒 DTLS SAS: <strong>{sessionCode}</strong>
          </div>
        )}
      </header>

      {!isConnected ? (
        <div className="connect-container">
          <p>Koppelcode & Wachtwoord:</p>
          <input
            type="text"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            placeholder="Kamer Code (bijv. 1234)"
            className="input"
            disabled={isConnecting}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Geheim Wachtwoord"
            className="input input-spaced"
            disabled={isConnecting}
          />
          <div className="connect-actions">
            <button
              onClick={handleGenerateCredentials}
              className="btn-secondary"
              disabled={isConnecting}
              type="button"
            >
              Genereer Sterke Code
            </button>
            <button
              onClick={handleConnect}
              className="btn"
              disabled={isConnecting}
            >
              {isConnecting ? 'Bezig met verbinden...' : 'Veilig Verbinden'}
            </button>
          </div>
          <p className="instruction">
            Spreek een code en wachtwoord af. Het wachtwoord en je kamercode verlaten nooit leesbaar je browser (ECDH P-256 + DTLS).
          </p>
        </div>
      ) : (
        <div className="chat-container">
          <div className="messages-list">
            {messages.map((m, index) => (
              <div key={index} className={`message-bubble ${m.isMe ? 'my-message' : 'their-message'}`}>
                {m.text}
              </div>
            ))}
          </div>
          <div className="input-container">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder="Typ een bericht..."
              className="chat-input"
            />
            <button onClick={handleSend} className="btn">Stuur</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
