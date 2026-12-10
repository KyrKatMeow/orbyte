const { expo } = require('./app.json');

module.exports = () => {
  const googleMapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  return {
    ...expo,
    plugins: [
      ...expo.plugins,
      ['expo-maps', {
        requestLocationPermission: true,
        locationPermission: 'Show nearby places and friends who choose to share their location.',
      }],
      ['@config-plugins/react-native-webrtc', {
        microphonePermission: 'Join Orbyte calls with your microphone.',
      }],
    ],
    android: {
      ...expo.android,
      ...(googleMapsKey ? { config: { ...expo.android.config, googleMaps: { apiKey: googleMapsKey } } } : {}),
    },
  };
};
