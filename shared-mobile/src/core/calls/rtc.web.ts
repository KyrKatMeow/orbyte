export function getRTC() {
  return {
    RTCPeerConnection: globalThis.RTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate,
  };
}

export async function requestCallMedia() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires a secure connection and a supported browser.');
  return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}
