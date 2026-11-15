export const MqttTopics = {
  // Mobile / Client gửi lệnh điểm danh lên topic này
  commands: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/commands`,

  // Shared Subscription (MQTT 5): Cho phép nhiều bản API cùng lắng nghe và chia tải, mỗi lệnh chỉ 1 bản API nhận
  apiSharedCommands: () => `$share/api/tour/+/round/+/commands`,

  // API phát tán Event đã qua xử lý Redis ra topic này tới tất cả người dùng trong chuyến
  events: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/events`,

  // Thông báo thay đổi trạng thái Round (ROUND_OPENED, ROUND_CLOSED)
  status: (tripId: string, roundId: string) => `tour/${tripId}/round/${roundId}/status`,

  // Kênh thông báo cá nhân cho từng Hướng dẫn viên
  notify: (tripId: string, userId: string) => `tour/${tripId}/notify/${userId}`,
};
