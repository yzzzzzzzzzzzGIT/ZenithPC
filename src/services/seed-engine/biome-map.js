/**
 * Minecraft (cubiomes) 群系 id -> 名称 / 颜色 / 维度
 *
 * 数据来源：Axolotl Launcher 的 seed-map/biomes.ts（调色板与 cubiomes 一致）。
 * 名称同时给出中英，供界面按语言显示。
 */

/** id -> { zh, en, color, dim } */
export const MC_BIOMES = {
  0: { zh: '海洋', en: 'Ocean', color: '#000070', dim: 'overworld' },
  1: { zh: '平原', en: 'Plains', color: '#8DB360', dim: 'overworld' },
  2: { zh: '沙漠', en: 'Desert', color: '#FA9418', dim: 'overworld' },
  3: { zh: '风袭丘陵', en: 'Windswept Hills', color: '#606060', dim: 'overworld' },
  4: { zh: '森林', en: 'Forest', color: '#056621', dim: 'overworld' },
  5: { zh: '针叶林', en: 'Taiga', color: '#0B6A5F', dim: 'overworld' },
  6: { zh: '沼泽', en: 'Swamp', color: '#07F9B2', dim: 'overworld' },
  7: { zh: '河流', en: 'River', color: '#0000FF', dim: 'overworld' },
  8: { zh: '下界荒地', en: 'Nether Wastes', color: '#572526', dim: 'nether' },
  9: { zh: '末地', en: 'The End', color: '#8080FF', dim: 'end' },
  10: { zh: '冻洋', en: 'Frozen Ocean', color: '#7070D6', dim: 'overworld' },
  11: { zh: '冻河', en: 'Frozen River', color: '#A0A0FF', dim: 'overworld' },
  12: { zh: '雪原', en: 'Snowy Plains', color: '#FFFFFF', dim: 'overworld' },
  14: { zh: '蘑菇岛', en: 'Mushroom Fields', color: '#FF00FF', dim: 'overworld' },
  16: { zh: '沙滩', en: 'Beach', color: '#FADE55', dim: 'overworld' },
  21: { zh: '丛林', en: 'Jungle', color: '#507B0A', dim: 'overworld' },
  23: { zh: '稀疏丛林', en: 'Sparse Jungle', color: '#60930F', dim: 'overworld' },
  24: { zh: '深海', en: 'Deep Ocean', color: '#000030', dim: 'overworld' },
  25: { zh: '石岸', en: 'Stony Shore', color: '#A2A284', dim: 'overworld' },
  26: { zh: '雪滩', en: 'Snowy Beach', color: '#FAF0C0', dim: 'overworld' },
  27: { zh: '白桦森林', en: 'Birch Forest', color: '#307444', dim: 'overworld' },
  29: { zh: '黑森林', en: 'Dark Forest', color: '#40511A', dim: 'overworld' },
  30: { zh: '雪林', en: 'Snowy Taiga', color: '#31554A', dim: 'overworld' },
  32: { zh: '原始松林', en: 'Old Growth Pine Taiga', color: '#596651', dim: 'overworld' },
  34: { zh: '风袭森林', en: 'Windswept Forest', color: '#5B7352', dim: 'overworld' },
  35: { zh: '热带草原', en: 'Savanna', color: '#BDB25F', dim: 'overworld' },
  36: { zh: '热带高原', en: 'Savanna Plateau', color: '#A79D64', dim: 'overworld' },
  37: { zh: '恶地', en: 'Badlands', color: '#D94515', dim: 'overworld' },
  38: { zh: '疏林恶地', en: 'Wooded Badlands', color: '#B09765', dim: 'overworld' },
  40: { zh: '末地小岛', en: 'Small End Islands', color: '#4B4BAB', dim: 'end' },
  41: { zh: '末地内陆', en: 'End Midlands', color: '#C9C959', dim: 'end' },
  42: { zh: '末地高地', en: 'End Highlands', color: '#B5B536', dim: 'end' },
  43: { zh: '末地荒地', en: 'End Barrens', color: '#7070CC', dim: 'end' },
  44: { zh: '暖洋', en: 'Warm Ocean', color: '#0000AC', dim: 'overworld' },
  45: { zh: '温水洋', en: 'Lukewarm Ocean', color: '#000090', dim: 'overworld' },
  46: { zh: '冷水洋', en: 'Cold Ocean', color: '#202070', dim: 'overworld' },
  48: { zh: '深温水洋', en: 'Deep Lukewarm Ocean', color: '#000040', dim: 'overworld' },
  49: { zh: '深冷水洋', en: 'Deep Cold Ocean', color: '#202038', dim: 'overworld' },
  50: { zh: '深冻洋', en: 'Deep Frozen Ocean', color: '#404090', dim: 'overworld' },
  129: { zh: '向日葵平原', en: 'Sunflower Plains', color: '#B5DB88', dim: 'overworld' },
  131: { zh: '风袭砂砾丘陵', en: 'Windswept Gravelly Hills', color: '#888888', dim: 'overworld' },
  132: { zh: '繁花森林', en: 'Flower Forest', color: '#2D8E49', dim: 'overworld' },
  140: { zh: '冰刺之地', en: 'Ice Spikes', color: '#B4DCDC', dim: 'overworld' },
  155: { zh: '原始白桦林', en: 'Old Growth Birch Forest', color: '#589C6C', dim: 'overworld' },
  160: { zh: '原始云杉林', en: 'Old Growth Spruce Taiga', color: '#818E79', dim: 'overworld' },
  163: { zh: '风袭热带草原', en: 'Windswept Savanna', color: '#E5DA87', dim: 'overworld' },
  165: { zh: '侵蚀恶地', en: 'Eroded Badlands', color: '#FF6D3D', dim: 'overworld' },
  168: { zh: '竹林', en: 'Bamboo Jungle', color: '#849500', dim: 'overworld' },
  170: { zh: '灵魂沙峡谷', en: 'Soul Sand Valley', color: '#4D3A2E', dim: 'nether' },
  171: { zh: '绯红森林', en: 'Crimson Forest', color: '#981A11', dim: 'nether' },
  172: { zh: '诡异森林', en: 'Warped Forest', color: '#49907B', dim: 'nether' },
  173: { zh: '玄武岩三角洲', en: 'Basalt Deltas', color: '#645F63', dim: 'nether' },
  174: { zh: '溶洞', en: 'Dripstone Caves', color: '#4E3012', dim: 'overworld' },
  175: { zh: '繁茂洞穴', en: 'Lush Caves', color: '#283C00', dim: 'overworld' },
  177: { zh: '草甸', en: 'Meadow', color: '#60A445', dim: 'overworld' },
  178: { zh: '雪林', en: 'Grove', color: '#47726C', dim: 'overworld' },
  179: { zh: '积雪山坡', en: 'Snowy Slopes', color: '#C4C4C4', dim: 'overworld' },
  180: { zh: '尖峭山峰', en: 'Jagged Peaks', color: '#DCDCC8', dim: 'overworld' },
  181: { zh: '冰封山峰', en: 'Frozen Peaks', color: '#B0B3CE', dim: 'overworld' },
  182: { zh: '裸岩山峰', en: 'Stony Peaks', color: '#7B8F74', dim: 'overworld' },
  183: { zh: '深暗之域', en: 'Deep Dark', color: '#031F29', dim: 'overworld' },
  184: { zh: '红树林沼泽', en: 'Mangrove Swamp', color: '#2CCC8E', dim: 'overworld' },
  185: { zh: '樱花树林', en: 'Cherry Grove', color: '#FF91C8', dim: 'overworld' },
  186: { zh: '苍白之园', en: 'Pale Garden', color: '#696D95', dim: 'overworld' },
  187: { zh: '硫磺洞穴', en: 'Sulfur Caves', color: '#C8C828', dim: 'overworld' }
}

/** 取群系显示名 */
export function biomeName(id, localeId) {
  const b = MC_BIOMES[id]
  if (!b) return '# ' + id
  return localeId === 'en-US' ? b.en : b.zh
}

/** 取群系颜色（未知回退灰） */
export function biomeColor(id) {
  const b = MC_BIOMES[id]
  return b ? b.color : '#808080'
}
