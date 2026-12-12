import * as WebRTC from 'react-native-webrtc';

export function getRTC() { return WebRTC; }
export async function requestCallMedia() { return WebRTC.mediaDevices.getUserMedia({ audio: true, video: false }); }
