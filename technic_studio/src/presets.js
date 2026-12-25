// Starter LEGO Technic + DIY Robotics Presets (coordinates in mm, 1 stud = 8 mm)
// Rotations are in degrees [rx, ry, rz] (Three.js XYZ Euler order: Rz -> Ry -> Rx)

export const PRESETS = [
  {
    id: 'empty',
    name: 'Bàn trống (Tự ráp mới)',
    desc: 'Bàn ráp trống tỷ lệ 1:1 mm để bạn tự do lắp ghép từ đầu hoặc mở file .json',
    items: [],
  },
  {
    id: 'gearbox_n20',
    name: 'Hộp số N20 (16T→20T→24T)',
    desc: 'Bộ truyền động 3 bánh răng ăn khớp chính xác + bánh gai lớn Ø88 mm',
    items: [
      { partId: 'frame_5x7', pos: [0, 44, -16], rot: [90, 0, 0], color: '#a8afb8' },
      { partId: 'frame_5x7', pos: [0, 44, 16], rot: [90, 0, 0], color: '#a8afb8' },
      { partId: 'beam_1x5', pos: [-24, 28, 0], rot: [0, 90, 0], color: '#4f5661' },
      { partId: 'beam_1x5', pos: [24, 28, 0], rot: [0, 90, 0], color: '#4f5661' },
      { partId: 'beam_1x5', pos: [-24, 60, 0], rot: [0, 90, 0], color: '#4f5661' },
      { partId: 'beam_1x5', pos: [24, 60, 0], rot: [0, 90, 0], color: '#4f5661' },

      { partId: 'motor_n20', pos: [-20, 44, 0], rot: [0, -90, 0], color: '#d8ae42' },

      { partId: 'gear_16t', pos: [-20, 44, 24], rot: [0, 90, 0], color: '#f2c12e' },
      { partId: 'gear_20t', pos: [-2, 44, 24], rot: [0, 90, 0], color: '#a8afb8' },
      { partId: 'gear_24t', pos: [20, 44, 24], rot: [0, 90, 0], color: '#d9c598' },

      { partId: 'axle_5', pos: [-2, 44, 16], rot: [0, 90, 0], color: '#4f5661' },
      { partId: 'axle_9', pos: [20, 44, -4], rot: [0, 90, 0], color: '#a8afb8' },
      { partId: 'wheel_big', pos: [20, 44, -36], rot: [0, 90, 0], color: '#eef1f5' },
    ],
  },
  {
    id: 'steer_sg90',
    name: 'Cụm lái Servo SG90 (12T↔24T)',
    desc: 'Servo SG90 kéo bánh răng 12T ăn khớp 24T xoay càng bánh trước (đã tách tầng chống cấn)',
    items: [
      { partId: 'beam_1x7', pos: [0, 44, -8], rot: [0, 0, 0], color: '#4f5661' },
      { partId: 'beam_1x7', pos: [0, 44, 8], rot: [0, 0, 0], color: '#4f5661' },
      { partId: 'beam_1x3', pos: [-24, 52, 0], rot: [0, 90, 0], color: '#eb6b1c' },
      { partId: 'beam_1x3', pos: [24, 52, 0], rot: [0, 90, 0], color: '#eb6b1c' },
      { partId: 'pin_2', pos: [-24, 48, -8], rot: [0, 0, 0], color: '#1c63c9' },
      { partId: 'pin_2', pos: [-24, 48, 8], rot: [0, 0, 0], color: '#1c63c9' },
      { partId: 'pin_2', pos: [24, 48, -8], rot: [0, 0, 0], color: '#1c63c9' },
      { partId: 'pin_2', pos: [24, 48, 8], rot: [0, 0, 0], color: '#1c63c9' },

      { partId: 'servo_sg90', pos: [-12, 36, 0], rot: [0, 0, 0], color: '#1b7be0' },

      { partId: 'gear_12t', pos: [-6, 56, 0], rot: [0, 0, 90], color: '#d12c2c' },
      { partId: 'gear_24t', pos: [12, 56, 0], rot: [0, 0, 90], color: '#eef1f5' },

      { partId: 'axle_5', pos: [12, 44, 0], rot: [0, 0, 90], color: '#a8afb8' },

      { partId: 'beam_1x5', pos: [12, 40, 0], rot: [0, 90, 0], color: '#a8afb8' },
      { partId: 'beam_1x3', pos: [12, 28, -16], rot: [0, 0, 90], color: '#252932' },
      { partId: 'beam_1x3', pos: [12, 28, 16], rot: [0, 0, 90], color: '#252932' },
      { partId: 'axle_5', pos: [12, 22, 0], rot: [0, 90, 0], color: '#d9c598' },
      { partId: 'wheel_small', pos: [12, 22, 0], rot: [0, 90, 0], color: '#eef1f5' },
    ],
  },
  {
    id: 'chassis_4w',
    name: 'Khung gầm 4 bánh cơ bản',
    desc: 'Khung 7×11 + 2 trục 12L + 4 bánh gân nhỏ để bạn tự độ thêm động cơ',
    items: [
      { partId: 'frame_7x11', pos: [0, 22, 0], rot: [0, 0, 0], color: '#a8afb8' },
      { partId: 'axle_12', pos: [-32, 22, 0], rot: [0, 90, 0], color: '#252932' },
      { partId: 'axle_12', pos: [32, 22, 0], rot: [0, 90, 0], color: '#252932' },
      { partId: 'wheel_small', pos: [-32, 22, -40], rot: [0, 90, 0], color: '#eef1f5' },
      { partId: 'wheel_small', pos: [-32, 22, 40], rot: [0, 90, 0], color: '#eef1f5' },
      { partId: 'wheel_small', pos: [32, 22, -40], rot: [0, 90, 0], color: '#eef1f5' },
      { partId: 'wheel_small', pos: [32, 22, 40], rot: [0, 90, 0], color: '#eef1f5' },
      { partId: 'bush_full', pos: [-32, 22, -28], rot: [0, 90, 0], color: '#f2c12e' },
      { partId: 'bush_full', pos: [-32, 22, 28], rot: [0, 90, 0], color: '#f2c12e' },
      { partId: 'bush_full', pos: [32, 22, -28], rot: [0, 90, 0], color: '#f2c12e' },
      { partId: 'bush_full', pos: [32, 22, 28], rot: [0, 90, 0], color: '#f2c12e' },
    ],
  },
];
