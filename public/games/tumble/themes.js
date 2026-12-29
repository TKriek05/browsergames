// Tuimelrace: sky, light and the colours of every floor look and obstacle, per course.
// Sky, light and the colours of every floor look, per course.
export const THEMES = {
  fabriek: {
    sky: ['#7cc6f2', '#fde7c8'], fog: ['#f6dcc0', 90, 260],
    light: { dir: [-0.45, -1, -0.3], color: '#fff6e6', ambient: '#a8a2b8' },
    sun: { dir: [0.4, 0.42, -0.8], radius: 0.05, top: '#fffbe8', bottom: '#ffd9a0' },
    clouds: { count: 9, color: '#ffffff', shade: '#f2dccb', seed: 12 },
    pit: '#e2559a', pitDeep: '#b63578', pitZ: -6.5, ground: '#d9c7a8',
    looks: {
      start: ['#ffd23e', '#d9a81a'], checkpoint: ['#5cc8ff', '#2f8fc4'], finish: ['#ffffff', '#3a3a4a'],
      floor: ['#ffd23e', '#d9a81a'], belt: ['#3b3f4c', '#2a2d36'], rail: ['#e8423f', '#b52b29'], tile: ['#3e7bff', '#2a56c0'],
      metal: ['#9fb0c4', '#6f8096'], lift: ['#ff9a3e', '#c96a1c'], turntable: ['#b77dff', '#7f4cc4'],
    },
    bars: { sweeper: '#e8423f', sweeperHigh: '#3e7bff', windmill: '#5dd46a', hammer: '#ff9a3e', ball: '#e8423f', post: '#f4f0e6' },
  },
  kasteel: {
    sky: ['#5f9bd6', '#e4eef4'], fog: ['#d9e4ea', 100, 280],
    light: { dir: [-0.6, -1, -0.2], color: '#fff3dc', ambient: '#8e9aa8' },
    sun: { dir: [-0.5, 0.38, -0.75], radius: 0.05, top: '#fffbe8', bottom: '#ffe0a8' },
    clouds: { count: 12, color: '#ffffff', shade: '#d6dde6', seed: 5 },
    pit: '#2f6f78', pitDeep: '#1d4d55', pitZ: -6.5, ground: '#5d8f45',
    looks: {
      start: ['#b9b2a4', '#8c8576'], checkpoint: ['#c9a24a', '#8c6d28'], finish: ['#c9a24a', '#6d5420'],
      floor: ['#b9b2a4', '#8c8576'], bridge: ['#9a6a3c', '#6a4426'], seesaw: ['#b07a44', '#6a4426'], stone: ['#a8a196', '#7d766a'],
      wall: ['#a29b8e', '#77705f'], tower: ['#c9a24a', '#6d5420'], rail: ['#8c8576', '#6d675b'],
    },
    bars: { hammer: '#6b6f78', ball: '#3d4048', sweeper: '#8a5a2b', windmill: '#8a5a2b', post: '#5e3c23', sweeperHigh: '#8a5a2b' },
  },
  wolken: {
    sky: ['#58a8f0', '#ffe9f4'], fog: ['#f3e6f4', 110, 300],
    light: { dir: [-0.35, -1, -0.45], color: '#f4eee6', ambient: '#8a8aac' },
    sun: { dir: [0.3, 0.5, -0.8], radius: 0.06, top: '#fffef0', bottom: '#ffe3f2' },
    clouds: { count: 16, color: '#ffffff', shade: '#e8dcf0', seed: 21, height: 0.2 },
    pit: '#6fa6e0', pitDeep: '#ffffff', pitZ: -26, ground: null,
    looks: {
      start: ['#f07ab4', '#c45a8e'], checkpoint: ['#f5c842', '#c99a1e'], finish: ['#f5b82e', '#c98a12'],
      floor: ['#7fb4ec', '#5a84c4'], cloud: ['#7fb4ec', '#5a84c4'], stone: ['#7cc44a', '#7a5a3a'], rainbow: ['#ff6b6b', '#c94c6a'],
      cloudTilt: ['#a98ae8', '#7c5fc0'], lift: ['#4fc4ea', '#2f94bc'], rail: ['#ffffff', '#dcd8ee'],
    },
    bars: { sweeper: '#ff9ad5', sweeperHigh: '#8fd1ff', windmill: '#ffd23e', hammer: '#b78cff', ball: '#b78cff', post: '#ffffff' },
  },
  ijs: {
    sky: ['#8cc8ee', '#eef6fb'], fog: ['#e6f0f6', 90, 260],
    light: { dir: [-0.4, -1, -0.35], color: '#f4f8ff', ambient: '#9fb0c8' },
    sun: { dir: [0.45, 0.32, -0.8], radius: 0.045, top: '#ffffff', bottom: '#fff2d6' },
    clouds: { count: 8, color: '#ffffff', shade: '#d8e4ee', seed: 31 },
    pit: '#2c6f9e', pitDeep: '#1f557c', pitZ: -6.5, ground: '#f4f8fb',
    looks: {
      start: ['#e8423f', '#a92d2b'], checkpoint: ['#ffb53e', '#c9811a'], finish: ['#ffffff', '#3a3a4a'],
      floor: ['#86c4e2', '#5f9bbc'], ice: ['#86c4e2', '#5f9bbc'], icestep: ['#8fcbe8', '#629cbc'], floe: ['#d8f1fb', '#a9d3e8'],
      snowbank: ['#ffffff', '#d6e2ec'], plank: ['#a8794a', '#6e4a2a'], rail: ['#ffffff', '#d6e2ec'],
    },
    bars: { plough: '#e8423f', icicle: '#bfe9ff', snowmill: '#ffffff', hammer: '#bfe9ff', sweeper: '#e8423f', post: '#4a6a8a' },
  },
  jungle: {
    sky: ['#79bfd9', '#f2efc6'], fog: ['#d9e6c2', 70, 220],
    light: { dir: [-0.5, -1, -0.25], color: '#fff2d0', ambient: '#8fa088' },
    sun: { dir: [-0.4, 0.45, -0.8], radius: 0.05, top: '#fffbe0', bottom: '#ffd98a' },
    clouds: { count: 10, color: '#ffffff', shade: '#e4e6cc', seed: 8 },
    pit: '#3f7f68', pitDeep: '#2b5e4c', pitZ: -6.5, ground: '#4f8a3a',
    looks: {
      start: ['#c8a060', '#8a6a3a'], checkpoint: ['#e07b39', '#a4541f'], finish: ['#ffd23e', '#9a7028'],
      floor: ['#c2b08a', '#8f7d5c'], rope: ['#b08a52', '#6e5230'], river: ['#5aa9a2', '#2f7370'], reed: ['#5f8f3a', '#3f6a28'],
      mossy: ['#7aa05a', '#5c6a50'], templestep: ['#b8a888', '#8a7a5e'], temple: ['#c2b08a', '#8f7d5c'],
      ruinwall: ['#a89878', '#7a6a52'], pillar: ['#bcae8e', '#7f6f55'], rail: ['#a89878', '#7a6a52'],
    },
    bars: { log: '#7a5232', stonewheel: '#9a9080', totem: '#c0502e', hammer: '#7a5232', sweeper: '#c0502e', windmill: '#9a9080', post: '#5e3c23' },
  },
  ruimte: {
    sky: ['#04061a', '#1b2152'], fog: ['#121838', 120, 340],
    light: { dir: [-0.3, -1, -0.5], color: '#e8f0ff', ambient: '#6a7298' },
    sun: { dir: [0.5, 0.25, -0.8], radius: 0.035, top: '#ffffff', bottom: '#cfe0ff' },
    clouds: null,
    pit: '#0a0e26', pitDeep: '#5ad1ff', pitZ: -40, ground: null,
    looks: {
      start: ['#ffb53e', '#7d8696'], checkpoint: ['#7fb8d4', '#4f6a8a'], finish: ['#ffffff', '#3a3f55'],
      floor: ['#c8ced8', '#7d8696'], deck: ['#c8ced8', '#7d8696'], panel: ['#e8ecf2', '#9aa3b4'], pad: ['#5ad1ff', '#2f6f9a'],
      tramp: ['#ff5a8a', '#3a3f55'], rail: ['#e8ecf2', '#9aa3b4'],
    },
    bars: { laser: '#ff3b3b', arm: '#d0d6e0', sweeper: '#ff3b3b', windmill: '#d0d6e0', hammer: '#d0d6e0', post: '#3a3f55' },
  },
};
export const RAINBOW = ['#ff6b6b', '#ffa94d', '#ffe066', '#69db7c', '#4dabf7', '#9775fa'];
