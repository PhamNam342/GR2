// Bản build trình duyệt của mqtt.js (dùng WebSocket có sẵn của React Native, không cần polyfill Node)
declare module 'mqtt/dist/mqtt.esm.js' {
  import mqtt from 'mqtt';
  export default mqtt;
}
